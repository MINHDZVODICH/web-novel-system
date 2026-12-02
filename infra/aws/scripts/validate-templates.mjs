import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const TEMPLATE_FILES = [
  '00-registry.yaml',
  '01-network.yaml',
  '02-data.yaml',
  '03-media.yaml',
  '04-compute-edge.yaml',
];

const CFN_PSEUDO_PARAMS = new Set([
  'AWS::AccountId',
  'AWS::NotificationARNs',
  'AWS::NoValue',
  'AWS::Partition',
  'AWS::Region',
  'AWS::StackId',
  'AWS::StackName',
  'AWS::URLSuffix',
]);

const CFN_MANAGED_CACHE_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const CFN_MANAGED_CACHE_OPTIMIZED = '658327ea-f89d-4fab-a63d-7e88639e58f6';
const CFN_MANAGED_ALL_VIEWER_EXCEPT_HOST = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

function makeTag(tag, fnName, collection) {
  return {
    tag,
    ...(collection ? { collection } : {}),
    resolve(value) {
      const jsValue =
        value && typeof value.toJSON === 'function' ? value.toJSON() : value;
      if (fnName === 'Fn::GetAtt' && typeof jsValue === 'string') {
        const dotIdx = jsValue.indexOf('.');
        if (dotIdx === -1) {
          throw new Error(`Invalid !GetAtt target: ${jsValue}`);
        }
        return { [fnName]: [jsValue.slice(0, dotIdx), jsValue.slice(dotIdx + 1)] };
      }
      return { [fnName]: jsValue };
    },
  };
}

const CFN_CUSTOM_TAGS = [
  makeTag('!Ref', 'Ref'),
  makeTag('!Condition', 'Condition'),
  makeTag('!GetAtt', 'Fn::GetAtt'),
  makeTag('!GetAtt', 'Fn::GetAtt', 'seq'),
  makeTag('!Sub', 'Fn::Sub'),
  makeTag('!Sub', 'Fn::Sub', 'seq'),
  makeTag('!Join', 'Fn::Join', 'seq'),
  makeTag('!If', 'Fn::If', 'seq'),
  makeTag('!Equals', 'Fn::Equals', 'seq'),
  makeTag('!Not', 'Fn::Not', 'seq'),
  makeTag('!And', 'Fn::And', 'seq'),
  makeTag('!Or', 'Fn::Or', 'seq'),
  makeTag('!Select', 'Fn::Select', 'seq'),
  makeTag('!Split', 'Fn::Split', 'seq'),
  makeTag('!Base64', 'Fn::Base64'),
  makeTag('!Base64', 'Fn::Base64', 'seq'),
  makeTag('!Base64', 'Fn::Base64', 'map'),
  makeTag('!FindInMap', 'Fn::FindInMap', 'seq'),
  makeTag('!ImportValue', 'Fn::ImportValue'),
  makeTag('!ImportValue', 'Fn::ImportValue', 'seq'),
  makeTag('!ImportValue', 'Fn::ImportValue', 'map'),
  makeTag('!GetAZs', 'Fn::GetAZs'),
  makeTag('!GetAZs', 'Fn::GetAZs', 'map'),
  makeTag('!Transform', 'Fn::Transform', 'map'),
  makeTag('!Cidr', 'Fn::Cidr', 'seq'),
];

export function parseCfnYaml(source, filename = '<inline>') {
  const doc = parse(source, { customTags: CFN_CUSTOM_TAGS });
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error(`${filename}: expected CloudFormation template object`);
  }
  return doc;
}

function walkAst(node, visitor, path = '$') {
  visitor(node, path);
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      walkAst(node[i], visitor, `${path}[${i}]`);
    }
  } else if (node && typeof node === 'object') {
    for (const [key, val] of Object.entries(node)) {
      walkAst(val, visitor, `${path}.${key}`);
    }
  }
}

function hasKeyDeep(node, keyName) {
  let found = false;
  walkAst(node, (cur) => {
    if (cur && typeof cur === 'object' && !Array.isArray(cur) && keyName in cur) {
      found = true;
    }
  });
  return found;
}

function collectStringsDeep(node) {
  const strings = [];
  walkAst(node, (cur) => {
    if (typeof cur === 'string') {
      strings.push(cur);
    }
  });
  return strings;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

function findResourcesByType(template, resourceType) {
  const res = template.Resources || {};
  return Object.entries(res)
    .filter(([, def]) => def && def.Type === resourceType)
    .map(([logicalId, def]) => ({ logicalId, ...def }));
}

function isWildcardCidr(cidr) {
  return cidr === '0.0.0.0/0' || cidr === '::/0';
}

function checkTemplateBasicsAndRefs(name, tpl, errors) {
  if (tpl.AWSTemplateFormatVersion !== '2010-09-09') {
    errors.push(`${name}: AWSTemplateFormatVersion must be '2010-09-09'`);
  }
  if (typeof tpl.Description !== 'string' || !tpl.Description.trim()) {
    errors.push(`${name}: Description must be a non-empty string`);
  }
  if (!tpl.Resources || typeof tpl.Resources !== 'object' || Object.keys(tpl.Resources).length === 0) {
    errors.push(`${name}: Resources must be a non-empty object`);
    return;
  }

  const params = new Set(Object.keys(tpl.Parameters || {}));
  const resources = new Set(Object.keys(tpl.Resources || {}));
  const conditions = new Set(Object.keys(tpl.Conditions || {}));

  for (const [logicalId, def] of Object.entries(tpl.Resources)) {
    if (!def || typeof def.Type !== 'string' || !def.Type.startsWith('AWS::')) {
      errors.push(`${name}: resource ${logicalId} missing valid AWS:: Type`);
    }
    if (!def || !def.Properties || typeof def.Properties !== 'object') {
      errors.push(`${name}: resource ${logicalId} missing Properties`);
    }
    if (def?.Condition && !conditions.has(def.Condition)) {
      errors.push(`${name}: resource ${logicalId} references undefined Condition '${def.Condition}'`);
    }
  }

  for (const [outName, outDef] of Object.entries(tpl.Outputs || {})) {
    if (outDef && 'Export' in outDef) {
      errors.push(`${name}: output '${outName}' must NOT define Export (Preflight Ruling #6 prohibits Export/Fn::ImportValue)`);
    }
    if (outDef?.Condition && !conditions.has(outDef.Condition)) {
      errors.push(`${name}: output '${outName}' references undefined Condition '${outDef.Condition}'`);
    }
  }

  if (hasKeyDeep(tpl, 'Fn::ImportValue')) {
    errors.push(`${name}: template must NOT use Fn::ImportValue (Preflight Ruling #6)`);
  }

  walkAst(tpl, (cur, path) => {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) return;
    if (typeof cur.Ref === 'string') {
      const target = cur.Ref;
      if (!params.has(target) && !resources.has(target) && !CFN_PSEUDO_PARAMS.has(target)) {
        errors.push(`${name}: ${path}.Ref references unknown symbol '${target}'`);
      }
    }
    if (Array.isArray(cur['Fn::GetAtt']) && cur['Fn::GetAtt'].length >= 2) {
      const target = cur['Fn::GetAtt'][0];
      if (!resources.has(target)) {
        errors.push(`${name}: ${path}.Fn::GetAtt references unknown resource '${target}'`);
      }
    }
    if (
      typeof cur.Condition === 'string' &&
      Object.keys(cur).length === 1 &&
      !path.startsWith('$.Conditions')
    ) {
      if (!conditions.has(cur.Condition)) {
        errors.push(`${name}: ${path}.Condition references undefined condition '${cur.Condition}'`);
      }
    }
    if (Array.isArray(cur['Fn::If']) && typeof cur['Fn::If'][0] === 'string') {
      if (!conditions.has(cur['Fn::If'][0])) {
        errors.push(`${name}: ${path}.Fn::If references undefined condition '${cur['Fn::If'][0]}'`);
      }
    }
  });
}

function checkCrossStackWiring(templates, errors) {
  const outputsOf = (file) => new Set(Object.keys(templates[file]?.Outputs || {}));
  const paramsOf = (file) => new Set(Object.keys(templates[file]?.Parameters || {}));

  const requiredOutputs = {
    '00-registry.yaml': [
      'ArtifactsBucketName',
      'FrontendRepoUri',
      'BackendRepoUri',
      'OpenCodeRepoUri',
      'SsmSyncRepoUri',
    ],
    '01-network.yaml': [
      'VpcId',
      'PublicSubnetA',
      'PublicSubnetB',
      'PrivateAppSubnetA',
      'PrivateAppSubnetB',
      'PrivateDataSubnetA',
      'PrivateDataSubnetB',
      'AlbSGId',
      'AppFargateSGId',
      'WorkerEc2SGId',
      'DataSGId',
    ],
    '02-data.yaml': [
      'RdsEndpoint',
      'RdsPort',
      'RdsInstanceId',
      'DbSecretArn',
      'RedisEndpoint',
      'RedisPort',
      'RedisSecretArn',
    ],
    '03-media.yaml': [
      'MediaBucketName',
      'MediaBucketRegionalDomainName',
      'VerifyQueueUrl',
      'ResultQueueUrl',
      'OpsAlertTopicArn',
      'UploadPolicyArn',
      'WorkerMediaPolicyArn',
      'CloudSeedPolicyArn',
      'SesSendPolicyArn',
    ],
    '04-compute-edge.yaml': [
      'CloudFrontDistributionId',
      'CloudFrontDistributionArn',
      'CloudFrontDomainName',
      'CloudFrontOrigin',
      'CloudFrontKeyPairId',
      'AlbDnsName',
      'EcsClusterName',
      'FrontendServiceName',
      'BackendServiceName',
      'WorkerServiceName',
      'OpenCodeServiceName',
      'Ec2AutoScalingGroupName',
      'DbMigrateTaskDefinitionArn',
      'DbSeedTaskDefinitionArn',
    ],
  };

  for (const [file, keys] of Object.entries(requiredOutputs)) {
    const outSet = outputsOf(file);
    for (const key of keys) {
      if (!outSet.has(key)) {
        errors.push(`${file}: missing required Output '${key}'`);
      }
    }
  }

  const requiredParams = {
    '02-data.yaml': ['PrivateDataSubnetA', 'PrivateDataSubnetB', 'DataSGId'],
    '03-media.yaml': ['VerifierCodeBucket', 'VerifierCodeKey', 'OpsAlertEmail', 'CloudFrontOrigin'],
    '04-compute-edge.yaml': [
      'VpcId',
      'PublicSubnetA',
      'PublicSubnetB',
      'PrivateAppSubnetA',
      'PrivateAppSubnetB',
      'AlbSGId',
      'AppFargateSGId',
      'WorkerEc2SGId',
      'RdsEndpoint',
      'RdsPort',
      'RdsInstanceId',
      'DbSecretArn',
      'RedisEndpoint',
      'RedisPort',
      'RedisSecretArn',
      'MediaBucketName',
      'MediaBucketRegionalDomainName',
      'VerifyQueueUrl',
      'ResultQueueUrl',
      'OpsAlertTopicArn',
      'UploadPolicyArn',
      'WorkerMediaPolicyArn',
      'CloudSeedPolicyArn',
      'SesSendPolicyArn',
      'FrontendImage',
      'BackendImage',
      'OpenCodeImage',
      'SsmSyncImage',
      'OriginVerifySecret',
      'CloudFrontPublicKeyPem',
      'CloudFrontPrivateKeyPem',
      'JwtSigningKey',
      'ResetTokenOutboxKey',
      'RankingsCursorSecret',
      'InternalProxySecret',
      'SesFromEmail',
    ],
  };

  for (const [file, keys] of Object.entries(requiredParams)) {
    const paramSet = paramsOf(file);
    for (const key of keys) {
      if (!paramSet.has(key)) {
        errors.push(`${file}: missing required Parameter '${key}'`);
      }
    }
  }
}

function checkRegistryStack(tpl, errors) {
  const repos = findResourcesByType(tpl, 'AWS::ECR::Repository');
  const repoStrings = collectStringsDeep(repos).join(' ');
  for (const service of ['frontend', 'backend', 'opencode', 'ssm-sync']) {
    if (!repoStrings.includes(service)) {
      errors.push(`00-registry.yaml: missing ECR repository for '${service}'`);
    }
  }
  const buckets = findResourcesByType(tpl, 'AWS::S3::Bucket');
  const artifacts = buckets.find((b) => b.logicalId === 'ArtifactsBucket');
  if (!artifacts) {
    errors.push('00-registry.yaml: missing ArtifactsBucket resource');
    return;
  }
  const pab = artifacts.Properties.PublicAccessBlockConfiguration || {};
  for (const flag of ['BlockPublicAcls', 'BlockPublicPolicy', 'IgnorePublicAcls', 'RestrictPublicBuckets']) {
    if (pab[flag] !== true) {
      errors.push(`00-registry.yaml: ArtifactsBucket PublicAccessBlockConfiguration.${flag} must be true`);
    }
  }
  const policies = findResourcesByType(tpl, 'AWS::S3::BucketPolicy');
  const hasTlsDeny = policies.some((p) =>
    asArray(p.Properties?.PolicyDocument?.Statement).some(
      (s) => s.Effect === 'Deny' && s.Condition?.Bool?.['aws:SecureTransport'] === false,
    ),
  );
  if (!hasTlsDeny) {
    errors.push('00-registry.yaml: missing SSL-only Deny bucket policy on ArtifactsBucket');
  }
}

function checkNetworkStack(tpl, errors) {
  const sgs = findResourcesByType(tpl, 'AWS::EC2::SecurityGroup');
  const sgById = Object.fromEntries(sgs.map((sg) => [sg.logicalId, sg]));
  const standaloneIngress = findResourcesByType(tpl, 'AWS::EC2::SecurityGroupIngress');

  const getIngressRules = (sgId) => {
    const inline = asArray(sgById[sgId]?.Properties?.SecurityGroupIngress);
    const attached = standaloneIngress
      .filter((r) => r.Properties?.GroupId?.Ref === sgId)
      .map((r) => r.Properties);
    return [...inline, ...attached];
  };

  for (const requiredSg of ['AlbSG', 'AppFargateSG', 'WorkerEc2SG', 'DataSG']) {
    if (!sgById[requiredSg]) {
      errors.push(`01-network.yaml: missing SecurityGroup '${requiredSg}'`);
    }
  }

  for (const restrictedSg of ['DataSG', 'WorkerEc2SG', 'AlbSG', 'AppFargateSG']) {
    const rules = getIngressRules(restrictedSg);
    for (const rule of rules) {
      if (isWildcardCidr(rule.CidrIp) || isWildcardCidr(rule.CidrIpv6)) {
        errors.push(`01-network.yaml: ${restrictedSg} must NOT allow wildcard ingress (${rule.CidrIp || rule.CidrIpv6})`);
      }
    }
  }

  const dataRules = getIngressRules('DataSG');
  for (const port of [5432, 6379]) {
    for (const sourceSg of ['AppFargateSG', 'WorkerEc2SG']) {
      const ok = dataRules.some(
        (r) =>
          Number(r.FromPort) <= port &&
          Number(r.ToPort) >= port &&
          r.SourceSecurityGroupId?.Ref === sourceSg,
      );
      if (!ok) {
        errors.push(`01-network.yaml: DataSG missing port ${port} ingress from ${sourceSg}`);
      }
    }
  }

  const albRules = getIngressRules('AlbSG');
  for (const port of [80]) {
    const ok = albRules.some(
      (r) =>
        Number(r.FromPort) <= port &&
        Number(r.ToPort) >= port &&
        r.SourcePrefixListId?.Ref === 'CloudFrontPrefixListId',
    );
    if (!ok) {
      errors.push(`01-network.yaml: AlbSG missing CloudFrontPrefixListId ingress on port ${port}`);
    }
  }

  const workerRules = getIngressRules('WorkerEc2SG');
  const hasOpenCodeRule = workerRules.some(
    (r) => Number(r.FromPort) === 4096 && Number(r.ToPort) === 4096 && r.SourceSecurityGroupId?.Ref === 'AppFargateSG',
  );
  if (!hasOpenCodeRule) {
    errors.push('01-network.yaml: WorkerEc2SG missing port 4096 ingress from AppFargateSG');
  }

  const endpoints = findResourcesByType(tpl, 'AWS::EC2::VPCEndpoint');
  if (!endpoints.some((e) => e.Properties?.VpcEndpointType === 'Gateway')) {
    errors.push('01-network.yaml: missing S3 Gateway VPC Endpoint');
  }

  const flowLogs = findResourcesByType(tpl, 'AWS::EC2::FlowLog');
  if (flowLogs.length === 0) {
    errors.push('01-network.yaml: missing VPC FlowLog');
  }
}

function checkDataStack(tpl, errors) {
  const rds = findResourcesByType(tpl, 'AWS::RDS::DBInstance');
  if (rds.length === 0) {
    errors.push('02-data.yaml: missing AWS::RDS::DBInstance');
  } else {
    const props = rds[0].Properties;
    if (props.Engine !== 'postgres') {
      errors.push('02-data.yaml: RDS Engine must be postgres');
    }
    const enc = props.StorageEncrypted;
    const isConditionalEncryptedSnapshotRestore =
      enc &&
      typeof enc === 'object' &&
      Array.isArray(enc['Fn::If']) &&
      enc['Fn::If'][1]?.Ref === 'AWS::NoValue' &&
      enc['Fn::If'][2] === true;
    if (enc !== true && !isConditionalEncryptedSnapshotRestore) {
      errors.push('02-data.yaml: RDS StorageEncrypted must be true');
    }
    if (props.PubliclyAccessible !== false) {
      errors.push('02-data.yaml: RDS PubliclyAccessible must be false');
    }
    const backupVal = props.BackupRetentionPeriod;
    if (backupVal && typeof backupVal === 'object' && typeof backupVal.Ref === 'string') {
      const paramDef = tpl.Parameters?.[backupVal.Ref];
      const defaultNum = Number(paramDef?.Default);
      const minValNum = Number(paramDef?.MinValue);
      if (
        !paramDef ||
        !Number.isFinite(defaultNum) ||
        defaultNum < 1 ||
        paramDef.MinValue === undefined ||
        paramDef.MinValue === null ||
        !Number.isFinite(minValNum) ||
        minValNum < 1
      ) {
        errors.push(
          `02-data.yaml: RDS BackupRetentionPeriod parameter '${backupVal.Ref}' must exist with Default >= 1 and MinValue >= 1`,
        );
      }
    } else {
      const num =
        typeof backupVal === 'number' || typeof backupVal === 'string'
          ? Number(backupVal)
          : NaN;
      if (
        backupVal === undefined ||
        backupVal === null ||
        backupVal === '' ||
        !Number.isFinite(num) ||
        num < 1
      ) {
        errors.push('02-data.yaml: RDS BackupRetentionPeriod must be >= 1');
      }
    }
  }

  const redis = [
    ...findResourcesByType(tpl, 'AWS::ElastiCache::ReplicationGroup'),
    ...findResourcesByType(tpl, 'AWS::ElastiCache::CacheCluster'),
  ];
  if (redis.length === 0) {
    errors.push('02-data.yaml: missing ElastiCache Redis cluster/replication group');
  } else {
    const rProps = redis[0].Properties || {};
    if (rProps.Engine !== 'redis') {
      errors.push('02-data.yaml: ElastiCache Engine must be redis');
    }
    const sgRefs = asArray(rProps.SecurityGroupIds || rProps.VpcSecurityGroupIds);
    if (!sgRefs.some((sg) => sg?.Ref === 'DataSGId')) {
      errors.push('02-data.yaml: ElastiCache must attach DataSGId');
    }
  }
}

function checkMediaStack(tpl, errors) {
  const buckets = findResourcesByType(tpl, 'AWS::S3::Bucket');
  const mediaBucket = buckets.find((b) => b.logicalId === 'MediaBucket');
  if (!mediaBucket) {
    errors.push('03-media.yaml: missing MediaBucket');
  } else {
    const props = mediaBucket.Properties;
    const pab = props.PublicAccessBlockConfiguration || {};
    for (const flag of ['BlockPublicAcls', 'BlockPublicPolicy', 'IgnorePublicAcls', 'RestrictPublicBuckets']) {
      if (pab[flag] !== true) {
        errors.push(`03-media.yaml: MediaBucket PublicAccessBlockConfiguration.${flag} must be true`);
      }
    }
    if (props.VersioningConfiguration?.Status !== 'Enabled') {
      errors.push('03-media.yaml: MediaBucket VersioningConfiguration.Status must be Enabled');
    }
    const rules = asArray(props.LifecycleConfiguration?.Rules);
    const hasGlacierRule = rules.some(
      (r) =>
        r.Prefix === 'archives/' &&
        r.Status === 'Enabled' &&
        asArray(r.Transitions).some((t) => String(t.StorageClass).startsWith('GLACIER')),
    );
    if (!hasGlacierRule) {
      errors.push('03-media.yaml: MediaBucket missing archives/ Glacier lifecycle rule');
    }
    const queueConfigs = asArray(props.NotificationConfiguration?.QueueConfigurations);
    const hasStagingNotif = queueConfigs.some((q) =>
      asArray(q.Filter?.S3Key?.Rules).some((r) => r.Name === 'prefix' && r.Value === 'staging/'),
    );
    if (!hasStagingNotif) {
      errors.push('03-media.yaml: MediaBucket missing staging/ SQS notification');
    }
  }

  const bucketPolicies = findResourcesByType(tpl, 'AWS::S3::BucketPolicy');
  const statements = bucketPolicies.flatMap((p) => asArray(p.Properties?.PolicyDocument?.Statement));
  if (!statements.some((s) => s.Effect === 'Deny' && s.Condition?.Bool?.['aws:SecureTransport'] === false)) {
    errors.push('03-media.yaml: MediaBucketPolicy must deny aws:SecureTransport: false');
  }
  if (
    !statements.some(
      (s) =>
        s.Effect === 'Allow' &&
        s.Principal?.Service === 'cloudfront.amazonaws.com' &&
        collectStringsDeep(s.Action).includes('s3:GetObject') &&
        collectStringsDeep(s.Resource).some((r) => r.includes('/verified/*')),
    )
  ) {
    errors.push('03-media.yaml: MediaBucketPolicy must allow CloudFront OAC s3:GetObject on verified/*');
  }

  const lambdas = findResourcesByType(tpl, 'AWS::Lambda::Function');
  const verifier = lambdas.find((l) => l.logicalId === 'Verifier');
  if (!verifier) {
    errors.push('03-media.yaml: missing Verifier Lambda function');
  } else {
    if (verifier.Properties.Runtime !== 'nodejs22.x') {
      errors.push('03-media.yaml: Verifier Runtime must be nodejs22.x');
    }
    if (!asArray(verifier.Properties.Architectures).includes('x86_64')) {
      errors.push('03-media.yaml: Verifier Architectures must include x86_64');
    }
  }

  const managedPolicies = Object.fromEntries(
    findResourcesByType(tpl, 'AWS::IAM::ManagedPolicy').map((p) => [p.logicalId, p]),
  );
  const uploadStr = collectStringsDeep(managedPolicies.UploadPolicy).join(' ');
  if (!uploadStr.includes('staging/*') || !uploadStr.includes('archives/*')) {
    errors.push('03-media.yaml: UploadPolicy must cover both staging/* and archives/*');
  }
  const workerStr = collectStringsDeep(managedPolicies.WorkerMediaPolicy).join(' ');
  if (!workerStr.includes('archives/*') || !workerStr.includes('s3:ListBucketVersions')) {
    errors.push('03-media.yaml: WorkerMediaPolicy must cover archives/* and s3:ListBucketVersions');
  }
  const seedStr = collectStringsDeep(managedPolicies.CloudSeedPolicy).join(' ');
  if (!seedStr.includes('verified/*') || !seedStr.includes('s3:PutObject')) {
    errors.push('03-media.yaml: CloudSeedPolicy must allow s3:PutObject on verified/*');
  }
  const sesStr = collectStringsDeep(managedPolicies.SesSendPolicy).join(' ');
  if (!sesStr.includes('ses:SendEmail') || !sesStr.includes('ses:SendRawEmail')) {
    errors.push('03-media.yaml: SesSendPolicy must allow ses:SendEmail and ses:SendRawEmail');
  }

  const alarms = findResourcesByType(tpl, 'AWS::CloudWatch::Alarm');
  if (alarms.length < 2 || alarms.some((a) => !asArray(a.Properties?.AlarmActions).some((act) => act?.Ref === 'OpsAlertTopic'))) {
    errors.push('03-media.yaml: VerifyDlqAlarm and ResultDlqAlarm must notify OpsAlertTopic');
  }
}

function checkComputeEdgeStack(tpl, errors) {
  const clusters = findResourcesByType(tpl, 'AWS::ECS::Cluster');
  if (
    clusters.length === 0 ||
    !asArray(clusters[0].Properties?.ClusterSettings).some(
      (s) => s.Name === 'containerInsights' && s.Value === 'enabled',
    )
  ) {
    errors.push('04-compute-edge.yaml: ECS cluster must enable containerInsights');
  }

  const launchTemplates = findResourcesByType(tpl, 'AWS::EC2::LaunchTemplate');
  if (launchTemplates.length === 0) {
    errors.push('04-compute-edge.yaml: missing EC2 LaunchTemplate');
  } else {
    const data = launchTemplates[0].Properties?.LaunchTemplateData || {};
    const ebs = asArray(data.BlockDeviceMappings)[0]?.Ebs || {};
    if (ebs.Encrypted !== true || ebs.VolumeType !== 'gp3' || Number(ebs.VolumeSize) < 30) {
      errors.push('04-compute-edge.yaml: EC2 LaunchTemplate must configure encrypted gp3 >= 30 GB EBS volume');
    }
    const userDataStr = collectStringsDeep(data.UserData).join(' ');
    if (!userDataStr.includes('/mnt/ebs/opencode') || !userDataStr.includes('10001:10001')) {
      errors.push('04-compute-edge.yaml: EC2 LaunchTemplate UserData must prepare /mnt/ebs/opencode owned by 10001:10001');
    }
  }

  const listeners = findResourcesByType(tpl, 'AWS::ElasticLoadBalancingV2::Listener');
  const httpListener = listeners[0];
  const defaultAction = asArray(httpListener?.Properties?.DefaultActions)[0];
  if (
    !defaultAction ||
    defaultAction.Type !== 'fixed-response' ||
    String(defaultAction.FixedResponseConfig?.StatusCode) !== '403'
  ) {
    errors.push('04-compute-edge.yaml: ALB Listener default action must return fixed-response 403');
  }

  const rules = findResourcesByType(tpl, 'AWS::ElasticLoadBalancingV2::ListenerRule');
  if (rules.length < 3) {
    errors.push('04-compute-edge.yaml: ALB Listener must define rules for /api/v1/*, /health/*, and /*');
  }
  for (const rule of rules) {
    const hasOriginVerify = asArray(rule.Properties?.Conditions).some(
      (c) =>
        c.Field === 'http-header' &&
        c.HttpHeaderConfig?.HttpHeaderName === 'X-Origin-Verify' &&
        asArray(c.HttpHeaderConfig?.Values).length > 0,
    );
    if (!hasOriginVerify) {
      errors.push(`04-compute-edge.yaml: ListenerRule ${rule.logicalId} must require X-Origin-Verify header`);
    }
  }

  const distributions = findResourcesByType(tpl, 'AWS::CloudFront::Distribution');
  const oacs = findResourcesByType(tpl, 'AWS::CloudFront::OriginAccessControl');
  const keyGroups = findResourcesByType(tpl, 'AWS::CloudFront::KeyGroup');
  if (oacs.length === 0 || keyGroups.length === 0) {
    errors.push('04-compute-edge.yaml: missing CloudFront OriginAccessControl or KeyGroup');
  }
  if (distributions.length === 0) {
    errors.push('04-compute-edge.yaml: missing AWS::CloudFront::Distribution');
  } else {
    const distConfig = distributions[0].Properties?.DistributionConfig || {};
    const behaviors = asArray(distConfig.CacheBehaviors);
    const verified = behaviors.find((b) => b.PathPattern === '/verified/*');
    if (
      !verified ||
      asArray(verified.TrustedKeyGroups).length === 0 ||
      verified.CachePolicyId !== CFN_MANAGED_CACHE_DISABLED
    ) {
      errors.push('04-compute-edge.yaml: CloudFront /verified/* behavior must enforce TrustedKeyGroups and CachingDisabled');
    }
    const apiBehavior = behaviors.find((b) => b.PathPattern === '/api/*');
    const opencodeBehavior = behaviors.find((b) => b.PathPattern === '/opencode/*');
    const staticBehavior = behaviors.find((b) => b.PathPattern === '/_next/static/*');
    if (!staticBehavior || staticBehavior.CachePolicyId !== CFN_MANAGED_CACHE_OPTIMIZED) {
      errors.push('04-compute-edge.yaml: CloudFront /_next/static/* must use CachingOptimized');
    }
    for (const [label, b] of [
      ['/api/*', apiBehavior],
      ['/opencode/*', opencodeBehavior],
      ['DefaultCacheBehavior', distConfig.DefaultCacheBehavior],
    ]) {
      if (
        !b ||
        b.CachePolicyId !== CFN_MANAGED_CACHE_DISABLED ||
        b.OriginRequestPolicyId !== CFN_MANAGED_ALL_VIEWER_EXCEPT_HOST ||
        asArray(b.AllowedMethods).length < 7
      ) {
        errors.push(`04-compute-edge.yaml: CloudFront ${label} must use CachingDisabled, AllViewerExceptHostHeader, and all 7 methods`);
      }
    }
  }

  const taskDefs = findResourcesByType(tpl, 'AWS::ECS::TaskDefinition');
  const allEnvNames = new Set();
  const allSecretNames = new Set();
  for (const td of taskDefs) {
    for (const c of asArray(td.Properties?.ContainerDefinitions)) {
      walkAst(c.Environment, (node) => {
        if (node && typeof node === 'object' && typeof node.Name === 'string' && 'Value' in node) {
          allEnvNames.add(node.Name);
        }
      });
      walkAst(c.Secrets, (node) => {
        if (node && typeof node === 'object' && typeof node.Name === 'string' && 'ValueFrom' in node) {
          allSecretNames.add(node.Name);
        }
      });
    }
  }
  for (const requiredSecret of [
    'DATABASE_URL',
    'REDIS_URL',
    'JWT_SIGNING_KEY',
    'RESET_TOKEN_OUTBOX_KEY',
    'RANKINGS_CURSOR_SECRET',
    'INTERNAL_PROXY_SECRET',
    'CLOUDFRONT_PRIVATE_KEY',
    'OPENAI_API_KEY',
    'SEED_ADMIN_PASSWORD',
    'SEED_DEMO_PASSWORD',
  ]) {
    if (!allSecretNames.has(requiredSecret)) {
      errors.push(`04-compute-edge.yaml: ECS task definitions must inject ${requiredSecret} via Secrets (not plaintext env)`);
    }
  }
  for (const requiredEnv of [
    'WEB_ORIGIN',
    'APP_URL',
    'TRUST_PROXY_HOPS',
    'S3_MEDIA_BUCKET',
    'CLOUDFRONT_MEDIA_DOMAIN',
    'CLOUDFRONT_KEY_PAIR_ID',
    'MEDIA_VERIFY_QUEUE_URL',
    'MEDIA_RESULT_QUEUE_URL',
    'SES_FROM_EMAIL',
    'API_INTERNAL_BASE_URL',
    'OPENCODE_INTERNAL_URL',
    'OPENCODE_TOKEN_SSM_PARAM',
    'OPENCODE_ACTIVE_MODEL_SSM_PARAM',
    'ALLOW_CLOUD_SEED',
  ]) {
    if (!allEnvNames.has(requiredEnv)) {
      errors.push(`04-compute-edge.yaml: ECS task definitions missing Environment variable ${requiredEnv}`);
    }
  }

  if (findResourcesByType(tpl, 'AWS::CloudWatch::Dashboard').length === 0) {
    errors.push('04-compute-edge.yaml: missing CloudWatch Dashboard');
  }
  if (findResourcesByType(tpl, 'AWS::CloudWatch::Alarm').length < 4) {
    errors.push('04-compute-edge.yaml: missing required CloudWatch Alarms (5xx, p95, EC2 CPU, RDS FreeStorageSpace)');
  }
  const trails = findResourcesByType(tpl, 'AWS::CloudTrail::Trail');
  if (
    trails.length === 0 ||
    !asArray(trails[0].Properties?.EventSelectors).some((s) => s.IncludeManagementEvents === true)
  ) {
    errors.push('04-compute-edge.yaml: missing CloudTrail with IncludeManagementEvents: true');
  }
  const budgets = findResourcesByType(tpl, 'AWS::Budgets::Budget');
  if (budgets.length === 0 || asArray(budgets[0].Properties?.NotificationsWithSubscribers).length < 3) {
    errors.push('04-compute-edge.yaml: missing AWS Budgets with $10, $20, and $30 notification thresholds');
  }
}

export function validateParsedTemplates(templatesByName) {
  const errors = [];
  for (const file of TEMPLATE_FILES) {
    const tpl = templatesByName[file];
    if (!tpl) {
      errors.push(`Missing template: ${file}`);
      continue;
    }
    checkTemplateBasicsAndRefs(file, tpl, errors);
  }
  if (TEMPLATE_FILES.every((file) => Boolean(templatesByName[file]))) {
    checkCrossStackWiring(templatesByName, errors);
    checkRegistryStack(templatesByName['00-registry.yaml'], errors);
    checkNetworkStack(templatesByName['01-network.yaml'], errors);
    checkDataStack(templatesByName['02-data.yaml'], errors);
    checkMediaStack(templatesByName['03-media.yaml'], errors);
    checkComputeEdgeStack(templatesByName['04-compute-edge.yaml'], errors);
  }
  return { valid: errors.length === 0, errors };
}

export function validateTemplates(infraDir) {
  const parsed = {};
  for (const file of TEMPLATE_FILES) {
    const fullPath = resolve(infraDir, file);
    const raw = readFileSync(fullPath, 'utf8');
    parsed[file] = parseCfnYaml(raw, file);
  }
  return validateParsedTemplates(parsed);
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  const infraDir = resolve(dirname(currentFile), '..');
  const result = validateTemplates(infraDir);
  if (!result.valid) {
    console.error('CloudFormation template validation FAILED:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`CloudFormation template validation PASSED (${TEMPLATE_FILES.length} templates).`);
}
