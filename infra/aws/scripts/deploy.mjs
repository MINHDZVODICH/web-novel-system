import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  awsJson,
  awsText,
  describeStack,
  formatRedactedParameters,
  generateCloudFrontKeyPairPem,
  generateHexSecret,
  generateUrlSafeSecret,
  getStackName,
  parseCliArgs,
  runCommand,
  upsertCloudFormationStack,
} from './deploy-lib.mjs';
import { packageLambda } from './package-lambda.mjs';
import { TEMPLATE_FILES, validateTemplates } from './validate-templates.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const AWS_DIR = resolve(SCRIPT_DIR, '..');
const REPO_ROOT = resolve(AWS_DIR, '..', '..');
const DIST_DIR = resolve(AWS_DIR, 'dist');

function printHelp() {
  console.log(`Usage: node infra/aws/scripts/deploy.mjs [options]

Options:
  --region <aws-region>        AWS region (default: AWS_REGION or ap-southeast-1)
  --prefix <name>              Resource prefix (default: novelverse)
  --ops-email <email>          Operations alert email for SNS & AWS Budgets
  --ses-from-email <email>     Verified SES sender address (defaults to --ops-email)
  --web-origin <url>           Optional explicit WEB_ORIGIN/APP_URL override
  --nat-count <1|2>            NAT gateway count in 01-network.yaml (default: 1)
  --openai-api-key <key>       Optional OpenAI API key for OpenCode (or OPENAI_API_KEY env)
  --google-client-id <id>      Optional Google OAuth Client ID (or GOOGLE_CLIENT_ID env)
  --google-client-secret <sec> Optional Google OAuth Client Secret (or GOOGLE_CLIENT_SECRET env)
  --smtp-secret-arn <arn>      Optional Secrets Manager ARN for SMTP mail relay (or SMTP_SECRET_ARN env)
  --db-snapshot-id <id>        Optional RDS snapshot ID/ARN to restore existing data on 02-data deploy
  --state-file <path>          Path to idempotent secrets state JSON (under dist/ by default)
  --skip-build                 Skip Lambda packaging and Docker build/push
  --skip-seed                  Skip running DbSeedTaskDefinition after migrations
  --dry-run                    Validate templates locally and print redacted plan without AWS/Docker calls
  -h, --help                   Show this help message
`);
}

function saveSecretsState(statePath, state) {
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function loadOrCreateSecretsState(statePath, { persist = true } = {}) {
  let state = {};
  if (existsSync(statePath)) {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
  }

  let dirty = false;
  const ensure = (key, factory) => {
    if (!state[key]) {
      state[key] = factory();
      dirty = true;
    }
  };

  ensure('DbPassword', () => generateUrlSafeSecret(24));
  ensure('RedisAuthToken', () => generateUrlSafeSecret(24));
  ensure('OriginVerifySecret', () => generateUrlSafeSecret(32));
  ensure('JwtSigningKey', () => generateUrlSafeSecret(48));
  ensure('ResetTokenOutboxKey', () => generateHexSecret(32));
  ensure('RankingsCursorSecret', () => generateUrlSafeSecret(48));
  ensure('InternalProxySecret', () => generateUrlSafeSecret(32));
  ensure('SeedAdminPassword', () => generateUrlSafeSecret(24));
  ensure('SeedDemoPassword', () => generateUrlSafeSecret(24));
  ensure('CloudFrontKeyPair', () => generateCloudFrontKeyPairPem());

  if (dirty && persist) {
    saveSecretsState(statePath, state);
  }
  return state;
}

export function resolveSkipBuildVerifierKey({
  state,
  mediaStackName,
  region,
  describeStackFn = describeStack,
}) {
  if (typeof state?.verifierCodeKey === 'string' && state.verifierCodeKey.trim()) {
    return state.verifierCodeKey.trim();
  }
  const existingStack = describeStackFn(mediaStackName, region);
  const stackParam = existingStack?.Parameters?.find((p) => p.ParameterKey === 'VerifierCodeKey')?.ParameterValue;
  if (typeof stackParam === 'string' && stackParam.trim()) {
    return stackParam.trim();
  }
  throw new Error(
    `--skip-build cannot resolve VerifierCodeKey: no verifierCodeKey in state and no VerifierCodeKey parameter on stack ${mediaStackName}. Run without --skip-build first.`,
  );
}

function buildDockerCommands(repos) {
  return [
    {
      name: 'frontend',
      tag: `${repos.FrontendRepoUri}:latest`,
      args: [
        'build',
        '--platform',
        'linux/amd64',
        '-f',
        'frontend/Dockerfile',
        '--target',
        'runner',
        '--build-arg',
        'NEXT_PUBLIC_OPENCODE_URL=/opencode',
        '-t',
        `${repos.FrontendRepoUri}:latest`,
        '.',
      ],
    },
    {
      name: 'backend',
      tag: `${repos.BackendRepoUri}:latest`,
      args: [
        'build',
        '--platform',
        'linux/amd64',
        '-f',
        'backend/Dockerfile',
        '--target',
        'runner',
        '-t',
        `${repos.BackendRepoUri}:latest`,
        '.',
      ],
    },
    {
      name: 'seed',
      tag: `${repos.BackendRepoUri}:seed`,
      args: [
        'build',
        '--platform',
        'linux/amd64',
        '-f',
        'backend/Dockerfile.seed',
        '--build-arg',
        `BASE_IMAGE=${repos.BackendRepoUri}:latest`,
        '-t',
        `${repos.BackendRepoUri}:seed`,
        '.',
      ],
    },
    {
      name: 'opencode',
      tag: `${repos.OpenCodeRepoUri}:latest`,
      args: [
        'build',
        '--platform',
        'linux/amd64',
        '-f',
        'infra/opencode/Dockerfile',
        '-t',
        `${repos.OpenCodeRepoUri}:latest`,
        'infra/opencode',
      ],
    },
    {
      name: 'ssm-sync',
      tag: `${repos.SsmSyncRepoUri}:latest`,
      args: [
        'build',
        '--platform',
        'linux/amd64',
        '-f',
        'infra/opencode/ssm-sync/Dockerfile',
        '-t',
        `${repos.SsmSyncRepoUri}:latest`,
        'infra/opencode/ssm-sync',
      ],
    },
  ];
}

function runOneOffFargateTask({ cluster, taskDefinition, subnets, securityGroup, region, label }) {
  console.log(`[ecs] Starting one-off task ${label} (${taskDefinition})...`);
  const networkConfig = `awsvpcConfiguration={subnets=[${subnets.join(',')}],securityGroups=[${securityGroup}],assignPublicIp=DISABLED}`;
  const runResult = awsJson(
    [
      'ecs',
      'run-task',
      '--cluster',
      cluster,
      '--task-definition',
      taskDefinition,
      '--launch-type',
      'FARGATE',
      '--network-configuration',
      networkConfig,
    ],
    { region },
  );

  const taskArn = runResult?.tasks?.[0]?.taskArn;
  if (!taskArn) {
    throw new Error(`Failed to launch ${label} task: ${JSON.stringify(runResult?.failures || runResult)}`);
  }

  console.log(`[ecs] Waiting for ${label} task to finish (${taskArn})...`);
  runCommand('aws', ['ecs', 'wait', 'tasks-stopped', '--cluster', cluster, '--tasks', taskArn, '--region', region], {
    inherit: true,
  });

  const described = awsJson(['ecs', 'describe-tasks', '--cluster', cluster, '--tasks', taskArn], { region });
  const task = described?.tasks?.[0];
  const container = task?.containers?.[0];
  const exitCode = container?.exitCode;

  if (exitCode !== 0) {
    throw new Error(
      `One-off task ${label} failed (exitCode=${exitCode}, stopCode=${task?.stopCode}, reason=${task?.stoppedReason || container?.reason || 'unknown'})`,
    );
  }
  console.log(`[ecs] ${label} completed with exitCode=0.`);
}

export function ensureEcsAutoScalingServiceLinkedRole({ runCmd = runCommand } = {}) {
  const res = runCmd(
    'aws',
    ['iam', 'create-service-linked-role', '--aws-service-name', 'ecs.application-autoscaling.amazonaws.com'],
    { allowFailure: true },
  );
  if (res.status === 0) {
    console.log('[iam] Created ECS Application Auto Scaling service-linked role.');
    return { created: true };
  }
  const detail = `${res.stderr || ''}\n${res.stdout || ''}`.trim();
  if (/has been taken|already exists|EntityAlreadyExists/i.test(detail)) {
    console.log('[iam] ECS Application Auto Scaling service-linked role already exists.');
    return { created: false };
  }
  throw new Error(`Failed to ensure ECS Application Auto Scaling service-linked role: ${detail || `exit ${res.status}`}`);
}

export function forceEcsDeployments({ clusterName, services = [], region, runCmd = runCommand }) {
  if (!clusterName || !Array.isArray(services) || services.length === 0) {
    return;
  }
  for (const service of services) {
    if (!service) continue;
    console.log(`[ecs] Forcing new deployment for ${service} on cluster ${clusterName}...`);
    runCmd('aws', [
      'ecs',
      'update-service',
      '--cluster',
      clusterName,
      '--service',
      service,
      '--force-new-deployment',
      '--region',
      region,
    ]);
  }
}

export function withIsolatedDockerConfig(
  fn,
  { registryHost, username = 'AWS', password, baseEnv = process.env } = {},
) {
  const dockerConfigDir = mkdtempSync(join(tmpdir(), 'novelverse-docker-'));
  const configData = { auths: {} };
  if (registryHost && password) {
    configData.auths[registryHost] = {
      auth: Buffer.from(`${username}:${password}`, 'utf8').toString('base64'),
    };
    configData.credHelpers = { [registryHost]: '' };
  }
  writeFileSync(join(dockerConfigDir, 'config.json'), JSON.stringify(configData), {
    encoding: 'utf8',
    mode: 0o600,
  });
  const dockerEnv = { ...baseEnv, DOCKER_CONFIG: dockerConfigDir };
  try {
    return fn(dockerEnv, dockerConfigDir);
  } finally {
    rmSync(dockerConfigDir, { recursive: true, force: true });
  }
}

function ensureSesIdentityVerified(email, region) {
  if (!email || !email.includes('@')) {
    console.log('[ses] Skipping SES identity check (no valid email provided).');
    return;
  }
  const attrs = awsJson(
    ['ses', 'get-identity-verification-attributes', '--identities', email],
    { region, allowFailure: true },
  );
  const status = attrs?.VerificationAttributes?.[email]?.VerificationStatus;
  if (status === 'Success') {
    console.log(`[ses] Identity ${email} is already verified.`);
    return;
  }
  console.log(`[ses] Initiating SES email verification for ${email} (current status: ${status || 'None'})...`);
  runCommand('aws', ['ses', 'verify-email-identity', '--email-address', email, '--region', region]);
  console.warn(`[ses] IMPORTANT: Check ${email} inbox and click the AWS SES verification link so password-reset emails succeed.`);
}

function logStackParams(label, paramsObj) {
  console.log(`[plan] ${label} parameters:`, JSON.stringify(formatRedactedParameters(paramsObj)));
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const region = String(args.region || process.env.AWS_REGION || 'ap-southeast-1');
  const prefix = String(args.prefix || 'novelverse');
  const opsEmail = String(args['ops-email'] || '');
  const sesFromEmail = String(args['ses-from-email'] || opsEmail || 'noreply@novelverse.local');
  const webOrigin = String(args['web-origin'] || '');
  const natCount = String(args['nat-count'] || '1');
  const openAiApiKey = String(args['openai-api-key'] || process.env.OPENAI_API_KEY || '');
  const googleClientId = String(args['google-client-id'] || process.env.GOOGLE_CLIENT_ID || '');
  const googleClientSecret = String(args['google-client-secret'] || process.env.GOOGLE_CLIENT_SECRET || '');
  const smtpSecretArn = String(args['smtp-secret-arn'] || process.env.SMTP_SECRET_ARN || '');
  const dbSnapshotId = String(args['db-snapshot-id'] || process.env.DB_SNAPSHOT_ID || '');
  const skipBuild = Boolean(args['skip-build']);
  const skipSeed = Boolean(args['skip-seed']);
  const dryRun = Boolean(args['dry-run']);
  const statePath = resolve(
    String(args['state-file'] || resolve(DIST_DIR, `.deploy-state-${prefix}-${region}.json`)),
  );

  // 1. Local template structural validation
  const localValidation = validateTemplates(AWS_DIR);
  if (!localValidation.valid) {
    throw new Error(`Local CloudFormation template validation failed:\n${localValidation.errors.join('\n')}`);
  }
  console.log(`[validate] Local template invariants passed (${TEMPLATE_FILES.length} templates).`);

  const secrets = loadOrCreateSecretsState(statePath, { persist: !dryRun });

  if (dryRun) {
    const placeholderRepos = {
      FrontendRepoUri: `<account>.dkr.ecr.${region}.amazonaws.com/${prefix}/frontend`,
      BackendRepoUri: `<account>.dkr.ecr.${region}.amazonaws.com/${prefix}/backend`,
      OpenCodeRepoUri: `<account>.dkr.ecr.${region}.amazonaws.com/${prefix}/opencode`,
      SsmSyncRepoUri: `<account>.dkr.ecr.${region}.amazonaws.com/${prefix}/ssm-sync`,
    };
    console.log(JSON.stringify({
      mode: 'dry-run',
      region,
      prefix,
      statePath,
      skipBuild,
      skipSeed,
      templatesValidated: TEMPLATE_FILES,
      stacks: [
        getStackName(prefix, '00-registry'),
        getStackName(prefix, '01-network'),
        getStackName(prefix, '02-data'),
        getStackName(prefix, '03-media'),
        getStackName(prefix, '04-compute-edge'),
      ],
      sampleRedactedStack02Params: formatRedactedParameters({
        Prefix: prefix,
        DbPassword: secrets.DbPassword,
        RedisAuthToken: secrets.RedisAuthToken,
      }),
      sampleRedactedStack04Params: formatRedactedParameters({
        Prefix: prefix,
        OpsAlertEmail: opsEmail,
        SesFromEmail: sesFromEmail,
        WebOrigin: webOrigin,
        OriginVerifySecret: secrets.OriginVerifySecret,
        CloudFrontPublicKeyPem: secrets.CloudFrontKeyPair.publicKeyPem,
        CloudFrontPrivateKeyPem: secrets.CloudFrontKeyPair.privateKeyPem,
        JwtSigningKey: secrets.JwtSigningKey,
        ResetTokenOutboxKey: secrets.ResetTokenOutboxKey,
        RankingsCursorSecret: secrets.RankingsCursorSecret,
        InternalProxySecret: secrets.InternalProxySecret,
        OpenAiApiKey: openAiApiKey,
        GoogleClientId: googleClientId,
        GoogleClientSecret: googleClientSecret,
        SeedAdminPassword: secrets.SeedAdminPassword,
        SeedDemoPassword: secrets.SeedDemoPassword,
        SmtpSecretArn: smtpSecretArn,
      }),
      dockerBuilds: buildDockerCommands(placeholderRepos).map((c) => ['docker', ...c.args]),
    }, null, 2));
    return;
  }

  // 2. AWS CLI validation across all 5 templates
  runCommand('aws', ['sts', 'get-caller-identity', '--region', region, '--output', 'json']);
  for (const file of TEMPLATE_FILES) {
    const fullPath = resolve(AWS_DIR, file);
    runCommand('aws', ['cloudformation', 'validate-template', '--template-body', `file://${fullPath}`, '--region', region]);
  }
  console.log('[validate] aws cloudformation validate-template passed for all 5 templates.');

  // 3. Stack 00 - Registry & Artifacts bucket
  const regParams = { Prefix: prefix };
  logStackParams('00-registry', regParams);
  const regOut = upsertCloudFormationStack({
    stackName: getStackName(prefix, '00-registry'),
    templatePath: resolve(AWS_DIR, '00-registry.yaml'),
    parametersObj: regParams,
    capabilities: [],
    region,
  });

  // 4. Lambda package + Docker build/push
  let verifierCodeKey;
  if (!skipBuild) {
    const { outputZip } = packageLambda({ dryRun: false });
    const zipHash = createHash('sha256').update(readFileSync(outputZip)).digest('hex').slice(0, 12);
    verifierCodeKey = `lambda/image-verifier-${zipHash}.zip`;
    runCommand('aws', [
      's3',
      'cp',
      outputZip,
      `s3://${regOut.ArtifactsBucketName}/${verifierCodeKey}`,
      '--region',
      region,
    ], { inherit: true });
    secrets.verifierCodeKey = verifierCodeKey;
    saveSecretsState(statePath, secrets);

    const ecrRegistryHost = regOut.FrontendRepoUri.split('/')[0];
    const ecrPassword = awsText(['ecr', 'get-login-password'], { region });
    withIsolatedDockerConfig(
      (dockerEnv) => {
        for (const img of buildDockerCommands(regOut)) {
          console.log(`[docker] Building ${img.name} (${img.tag})...`);
          runCommand('docker', img.args, { cwd: REPO_ROOT, inherit: true });
          console.log(`[docker] Pushing ${img.tag}...`);
          runCommand('docker', ['push', img.tag], { cwd: REPO_ROOT, env: dockerEnv, inherit: true });
        }
      },
      { registryHost: ecrRegistryHost, password: ecrPassword },
    );
  } else {
    verifierCodeKey = resolveSkipBuildVerifierKey({
      state: secrets,
      mediaStackName: getStackName(prefix, '03-media'),
      region,
    });
    console.log(`[build] Skipping Lambda packaging and Docker builds (--skip-build); reusing VerifierCodeKey=${verifierCodeKey}.`);
  }

  // 5. Fetch CloudFront origin-facing Prefix List ID & deploy Stack 01
  const cfPrefixListId = awsText(
    [
      'ec2',
      'describe-managed-prefix-lists',
      '--filters',
      'Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing',
      '--query',
      'PrefixLists[0].PrefixListId',
    ],
    { region },
  );
  if (!cfPrefixListId || cfPrefixListId === 'None') {
    throw new Error('Could not resolve com.amazonaws.global.cloudfront.origin-facing managed prefix list ID');
  }

  const netParams = {
    Prefix: prefix,
    NatGatewayCount: natCount,
    CloudFrontPrefixListId: cfPrefixListId,
  };
  logStackParams('01-network', netParams);
  const netOut = upsertCloudFormationStack({
    stackName: getStackName(prefix, '01-network'),
    templatePath: resolve(AWS_DIR, '01-network.yaml'),
    parametersObj: netParams,
    region,
  });

  // 6. Deploy Stack 02 (Data)
  const dataParams = {
    Prefix: prefix,
    PrivateDataSubnetA: netOut.PrivateDataSubnetA,
    PrivateDataSubnetB: netOut.PrivateDataSubnetB,
    DataSGId: netOut.DataSGId,
    DbPassword: secrets.DbPassword,
    RedisAuthToken: secrets.RedisAuthToken,
    DbSnapshotIdentifier: dbSnapshotId,
  };
  logStackParams('02-data', dataParams);
  const dataOut = upsertCloudFormationStack({
    stackName: getStackName(prefix, '02-data'),
    templatePath: resolve(AWS_DIR, '02-data.yaml'),
    parametersObj: dataParams,
    capabilities: [],
    region,
  });

  // 7. Deploy Stack 03 (Media) initial pass
  const mediaParamsBase = {
    Prefix: prefix,
    VerifierCodeBucket: regOut.ArtifactsBucketName,
    VerifierCodeKey: verifierCodeKey,
    OpsAlertEmail: opsEmail,
    CloudFrontOrigin: '',
    CloudFrontDistributionArn: '',
    WebOrigin: webOrigin || 'http://127.0.0.1:3001',
  };
  logStackParams('03-media (initial)', mediaParamsBase);
  const mediaOut = upsertCloudFormationStack({
    stackName: getStackName(prefix, '03-media'),
    templatePath: resolve(AWS_DIR, '03-media.yaml'),
    parametersObj: mediaParamsBase,
    region,
  });

  // 8. Ensure ECS Application Auto Scaling service-linked role exists & deploy Stack 04 (Compute + Edge)
  ensureEcsAutoScalingServiceLinkedRole();
  const computeParams = {
    Prefix: prefix,
    OpsAlertEmail: opsEmail,
    VpcId: netOut.VpcId,
    PublicSubnetA: netOut.PublicSubnetA,
    PublicSubnetB: netOut.PublicSubnetB,
    PrivateAppSubnetA: netOut.PrivateAppSubnetA,
    PrivateAppSubnetB: netOut.PrivateAppSubnetB,
    AlbSGId: netOut.AlbSGId,
    AppFargateSGId: netOut.AppFargateSGId,
    WorkerEc2SGId: netOut.WorkerEc2SGId,
    RdsEndpoint: dataOut.RdsEndpoint,
    RdsPort: dataOut.RdsPort,
    RdsInstanceId: dataOut.RdsInstanceId,
    DbSecretArn: dataOut.DbSecretArn,
    RedisEndpoint: dataOut.RedisEndpoint,
    RedisPort: dataOut.RedisPort,
    RedisSecretArn: dataOut.RedisSecretArn,
    MediaBucketName: mediaOut.MediaBucketName,
    MediaBucketRegionalDomainName: mediaOut.MediaBucketRegionalDomainName,
    VerifyQueueUrl: mediaOut.VerifyQueueUrl,
    ResultQueueUrl: mediaOut.ResultQueueUrl,
    OpsAlertTopicArn: mediaOut.OpsAlertTopicArn,
    UploadPolicyArn: mediaOut.UploadPolicyArn,
    WorkerMediaPolicyArn: mediaOut.WorkerMediaPolicyArn,
    CloudSeedPolicyArn: mediaOut.CloudSeedPolicyArn,
    SesSendPolicyArn: mediaOut.SesSendPolicyArn,
    FrontendImage: `${regOut.FrontendRepoUri}:latest`,
    BackendImage: `${regOut.BackendRepoUri}:latest`,
    OpenCodeImage: `${regOut.OpenCodeRepoUri}:latest`,
    SsmSyncImage: `${regOut.SsmSyncRepoUri}:latest`,
    SeedImage: `${regOut.BackendRepoUri}:seed`,
    WebOrigin: webOrigin,
    SesFromEmail: sesFromEmail,
    OriginVerifySecret: secrets.OriginVerifySecret,
    CloudFrontPublicKeyPem: secrets.CloudFrontKeyPair.publicKeyPem,
    CloudFrontPrivateKeyPem: secrets.CloudFrontKeyPair.privateKeyPem,
    JwtSigningKey: secrets.JwtSigningKey,
    ResetTokenOutboxKey: secrets.ResetTokenOutboxKey,
    RankingsCursorSecret: secrets.RankingsCursorSecret,
    InternalProxySecret: secrets.InternalProxySecret,
    OpenAiApiKey: openAiApiKey,
    GoogleClientId: googleClientId,
    GoogleClientSecret: googleClientSecret,
    SeedAdminPassword: secrets.SeedAdminPassword,
    SeedDemoPassword: secrets.SeedDemoPassword,
    SmtpSecretArn: smtpSecretArn,
  };
  logStackParams('04-compute-edge', computeParams);
  let edgeHadNoCfnUpdates = false;
  const edgeOut = upsertCloudFormationStack({
    stackName: getStackName(prefix, '04-compute-edge'),
    templatePath: resolve(AWS_DIR, '04-compute-edge.yaml'),
    parametersObj: computeParams,
    region,
    onNoUpdates: () => {
      edgeHadNoCfnUpdates = true;
    },
  });

  // 9. Lock Stack 03 S3 CORS & OAC BucketPolicy to the live CloudFront distribution
  const mediaParamsFinal = {
    ...mediaParamsBase,
    CloudFrontOrigin: edgeOut.CloudFrontOrigin,
    CloudFrontDistributionArn: edgeOut.CloudFrontDistributionArn,
    WebOrigin: webOrigin || edgeOut.CloudFrontOrigin,
  };
  logStackParams('03-media (CloudFront lock)', mediaParamsFinal);
  upsertCloudFormationStack({
    stackName: getStackName(prefix, '03-media'),
    templatePath: resolve(AWS_DIR, '03-media.yaml'),
    parametersObj: mediaParamsFinal,
    region,
  });

  // 10. SES verification & ECS one-off DB migrate + seed
  ensureSesIdentityVerified(sesFromEmail, region);

  runOneOffFargateTask({
    cluster: edgeOut.EcsClusterName,
    taskDefinition: edgeOut.DbMigrateTaskDefinitionArn,
    subnets: [netOut.PrivateAppSubnetA, netOut.PrivateAppSubnetB],
    securityGroup: netOut.AppFargateSGId,
    region,
    label: 'db-migrate',
  });

  if (!skipSeed) {
    runOneOffFargateTask({
      cluster: edgeOut.EcsClusterName,
      taskDefinition: edgeOut.DbSeedTaskDefinitionArn,
      subnets: [netOut.PrivateAppSubnetA, netOut.PrivateAppSubnetB],
      securityGroup: netOut.AppFargateSGId,
      region,
      label: 'db-seed',
    });
  }

  // 11. Force ECS deployments if images were rebuilt without CFN changes, then wait for stability
  const services = [
    edgeOut.FrontendServiceName,
    edgeOut.BackendServiceName,
    edgeOut.WorkerServiceName,
    edgeOut.OpenCodeServiceName,
  ].filter(Boolean);
  if (!skipBuild && edgeHadNoCfnUpdates && services.length > 0) {
    forceEcsDeployments({
      clusterName: edgeOut.EcsClusterName,
      services,
      region,
    });
  }
  if (services.length > 0) {
    console.log(`[ecs] Waiting for services to stabilize: ${services.join(', ')}...`);
    runCommand(
      'aws',
      ['ecs', 'wait', 'services-stable', '--cluster', edgeOut.EcsClusterName, '--services', ...services, '--region', region],
      { inherit: true },
    );
  }

  console.log('\n=== Deployment Complete ===');
  console.log(`CloudFront Origin : ${edgeOut.CloudFrontOrigin}`);
  console.log(`ALB DNS           : ${edgeOut.AlbDnsName}`);
  console.log(`Media Bucket      : ${mediaOut.MediaBucketName}`);
  console.log(
    `Smoke Test Cmd    : node infra/aws/scripts/smoke-test-cloud.mjs --url ${edgeOut.CloudFrontOrigin} --alb-url http://${edgeOut.AlbDnsName} --bucket ${mediaOut.MediaBucketName} --region ${region}`,
  );
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().catch((err) => {
    console.error(`[deploy] ERROR: ${err.message}`);
    process.exit(1);
  });
}
