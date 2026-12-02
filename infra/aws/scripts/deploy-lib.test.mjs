import assert from 'node:assert/strict';
import { createSign, createVerify } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { emptyS3Bucket, handleHibernate, handlePause, handleResume, handleTeardown } from './cost-control.mjs';
import {
  ensureEcsAutoScalingServiceLinkedRole,
  forceEcsDeployments,
  resolveSkipBuildVerifierKey,
  withIsolatedDockerConfig,
} from './deploy.mjs';
import {
  SECRET_PARAMETER_KEYS,
  STACK_ORDER,
  TEARDOWN_STACK_ORDER,
  buildStackParameters,
  extractCoverUrls,
  formatRedactedParameters,
  generateCloudFrontKeyPairPem,
  generateHexSecret,
  generateUrlSafeSecret,
  getStackName,
  hasSecureRefreshCookie,
  parseCliArgs,
  parseStackOutputs,
  upsertCloudFormationStack,
} from './deploy-lib.mjs';

test('generateCloudFrontKeyPairPem returns valid SPKI public and PKCS#8 private RSA-2048 keys that sign and verify', () => {
  const { publicKeyPem, privateKeyPem } = generateCloudFrontKeyPairPem();

  assert.equal(publicKeyPem.startsWith('-----BEGIN PUBLIC KEY-----\n'), true);
  assert.equal(publicKeyPem.trimEnd().endsWith('-----END PUBLIC KEY-----'), true);
  assert.equal(privateKeyPem.startsWith('-----BEGIN PRIVATE KEY-----\n'), true);
  assert.equal(privateKeyPem.trimEnd().endsWith('-----END PRIVATE KEY-----'), true);

  const payload = Buffer.from('https://d111111abcdef8.cloudfront.net/verified/covers/test.webp');
  const signer = createSign('RSA-SHA1');
  signer.update(payload);
  const signature = signer.sign(privateKeyPem);

  const verifier = createVerify('RSA-SHA1');
  verifier.update(payload);
  assert.equal(verifier.verify(publicKeyPem, signature), true);
});

test('generateHexSecret produces exact lowercase hex strings of 2*bytes length', () => {
  const secret = generateHexSecret(32);
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.notEqual(generateHexSecret(32), generateHexSecret(32));
});

test('generateUrlSafeSecret produces URL-safe and JSON-safe alphanumeric strings', () => {
  const secret = generateUrlSafeSecret(24);
  assert.equal(secret.length, 24);
  assert.match(secret, /^[A-Za-z0-9]{24}$/);
  assert.throws(() => generateUrlSafeSecret(0), /positive integer/i);
});

test('buildStackParameters serializes defined entries to CloudFormation JSON ParameterKey/ParameterValue array', () => {
  const params = buildStackParameters({
    Prefix: 'novelverse',
    OpsAlertEmail: '',
    NatGatewayCount: 1,
    OptionalOmitted: undefined,
    NullOmitted: null,
  });

  assert.deepEqual(params, [
    { ParameterKey: 'Prefix', ParameterValue: 'novelverse' },
    { ParameterKey: 'OpsAlertEmail', ParameterValue: '' },
    { ParameterKey: 'NatGatewayCount', ParameterValue: '1' },
  ]);
});

test('formatRedactedParameters redacts secret parameter values without mutating input', () => {
  const input = {
    Prefix: 'novelverse',
    DbPassword: 'SuperSecretDbPassword123',
    ResetTokenOutboxKey: 'a'.repeat(64),
    CloudFrontPrivateKeyPem: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    WebOrigin: 'https://example.cloudfront.net',
  };

  const redacted = formatRedactedParameters(input, SECRET_PARAMETER_KEYS);

  assert.equal(redacted.Prefix, 'novelverse');
  assert.equal(redacted.WebOrigin, 'https://example.cloudfront.net');
  assert.equal(redacted.DbPassword, '[REDACTED]');
  assert.equal(redacted.ResetTokenOutboxKey, '[REDACTED]');
  assert.equal(redacted.CloudFrontPrivateKeyPem, '[REDACTED]');
  assert.equal(input.DbPassword, 'SuperSecretDbPassword123');
});

test('parseStackOutputs maps describe-stacks JSON, Stack objects, and Outputs arrays cleanly', () => {
  const describeJson = JSON.stringify({
    Stacks: [
      {
        StackName: 'novelverse-00-registry',
        Outputs: [
          { OutputKey: 'ArtifactsBucketName', OutputValue: 'novelverse-artifacts-123-ap-southeast-1' },
          { OutputKey: 'FrontendRepoUri', OutputValue: '123.dkr.ecr.ap-southeast-1.amazonaws.com/novelverse/frontend' },
        ],
      },
    ],
  });

  assert.deepEqual(parseStackOutputs(describeJson), {
    ArtifactsBucketName: 'novelverse-artifacts-123-ap-southeast-1',
    FrontendRepoUri: '123.dkr.ecr.ap-southeast-1.amazonaws.com/novelverse/frontend',
  });

  assert.deepEqual(
    parseStackOutputs({ Outputs: [{ OutputKey: 'VpcId', OutputValue: 'vpc-0abc123' }] }),
    { VpcId: 'vpc-0abc123' },
  );
});

test('STACK_ORDER, TEARDOWN_STACK_ORDER, and getStackName follow reverse deployment order', () => {
  assert.deepEqual([...STACK_ORDER].reverse(), TEARDOWN_STACK_ORDER);
  assert.equal(getStackName('novelverse', '04-compute-edge'), 'novelverse-04-compute-edge');
});

test('extractCoverUrls extracts unique /verified/ cover URLs from /api/v1/home payload', () => {
  const payload = {
    hero: {
      coverUrl: 'https://d123.cloudfront.net/verified/covers/hero.webp?Expires=999&Signature=abc&Key-Pair-Id=K1',
    },
    shelves: [
      {
        items: [
          { coverUrl: '/verified/covers/book1.webp?Expires=111' },
          { coverUrl: 'https://d123.cloudfront.net/verified/covers/hero.webp?Expires=999&Signature=abc&Key-Pair-Id=K1' },
          { coverUrl: '/assets/placeholder.png' },
        ],
      },
    ],
  };

  assert.deepEqual(extractCoverUrls(payload), [
    'https://d123.cloudfront.net/verified/covers/hero.webp?Expires=999&Signature=abc&Key-Pair-Id=K1',
    '/verified/covers/book1.webp?Expires=111',
  ]);
});

test('hasSecureRefreshCookie requires __Secure-refresh with HttpOnly and Secure attributes', () => {
  assert.equal(
    hasSecureRefreshCookie([
      '__Secure-refresh=tok123; Max-Age=604800; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Secure',
    ]),
    true,
  );
  assert.equal(
    hasSecureRefreshCookie([
      '__Secure-refresh=tok123; Path=/api/v1/auth; HttpOnly; SameSite=Lax',
    ]),
    false,
  );
  assert.equal(
    hasSecureRefreshCookie([
      'refresh=tok123; Path=/api/v1/auth; HttpOnly; Secure',
    ]),
    false,
  );
});

test('parseCliArgs parses flags, equals-syntax, and boolean options cleanly', () => {
  const parsed = parseCliArgs([
    '--region',
    'ap-southeast-1',
    '--prefix=novelverse',
    '--dry-run',
    '--yes',
  ]);
  assert.equal(parsed.region, 'ap-southeast-1');
  assert.equal(parsed.prefix, 'novelverse');
  assert.equal(parsed['dry-run'], true);
  assert.equal(parsed.yes, true);
});

test('resolveSkipBuildVerifierKey uses state verifierCodeKey, falls back to 03-media stack parameter, and throws if missing', () => {
  assert.equal(
    resolveSkipBuildVerifierKey({
      state: { verifierCodeKey: 'lambda/image-verifier-abc123.zip' },
      mediaStackName: 'novelverse-03-media',
      region: 'ap-southeast-1',
      describeStackFn: () => {
        throw new Error('should not query CFN when state already has verifierCodeKey');
      },
    }),
    'lambda/image-verifier-abc123.zip',
  );

  assert.equal(
    resolveSkipBuildVerifierKey({
      state: {},
      mediaStackName: 'novelverse-03-media',
      region: 'ap-southeast-1',
      describeStackFn: () => ({
        Parameters: [
          { ParameterKey: 'Prefix', ParameterValue: 'novelverse' },
          { ParameterKey: 'VerifierCodeKey', ParameterValue: 'lambda/image-verifier-fromstack.zip' },
        ],
      }),
    }),
    'lambda/image-verifier-fromstack.zip',
  );

  assert.throws(
    () =>
      resolveSkipBuildVerifierKey({
        state: {},
        mediaStackName: 'novelverse-03-media',
        region: 'ap-southeast-1',
        describeStackFn: () => null,
      }),
    /--skip-build.*VerifierCodeKey/i,
  );
});

test('handlePause suspends Application Auto Scaling with min-capacity 0 for frontend and backend before scaling ECS to 0', async () => {
  const calls = [];
  const deps = {
    getStackOutputsFn: (stackName) => {
      if (stackName === 'novelverse-04-compute-edge') {
        return {
          EcsClusterName: 'novelverse-cluster',
          FrontendServiceName: 'novelverse-frontend',
          BackendServiceName: 'novelverse-backend',
          WorkerServiceName: 'novelverse-worker',
          OpenCodeServiceName: 'novelverse-opencode',
          Ec2AutoScalingGroupName: 'novelverse-ecs-ec2-asg',
        };
      }
      return { RdsInstanceId: 'novelverse-postgres' };
    },
    awsJsonFn: () => ({ DBInstances: [{ DBInstanceStatus: 'available' }] }),
    runCmd: (cmd, args) => {
      calls.push([cmd, ...args]);
      return { status: 0, stdout: '', stderr: '' };
    },
  };

  await handlePause({ prefix: 'novelverse', region: 'ap-southeast-1', dryRun: false }, deps);

  const aasCalls = calls.filter((c) => c[1] === 'application-autoscaling' && c[2] === 'register-scalable-target');
  assert.equal(aasCalls.length, 2);
  for (const svc of ['novelverse-frontend', 'novelverse-backend']) {
    const match = aasCalls.find((c) => c.includes(`service/novelverse-cluster/${svc}`));
    assert.ok(match, `expected register-scalable-target for ${svc}`);
    assert.equal(match[match.indexOf('--min-capacity') + 1], '0');
    const suspended = JSON.parse(match[match.indexOf('--suspended-state') + 1]);
    assert.deepEqual(suspended, {
      DynamicScalingInSuspended: true,
      DynamicScalingOutSuspended: true,
      ScheduledScalingSuspended: true,
    });
  }
});

test('handleResume waits for db-instance-stopped when RDS is stopping, restores Application Auto Scaling min-capacity 1, and handles starting cleanly', async () => {
  const calls = [];
  const makeDeps = (rdsStatus) => ({
    getStackOutputsFn: (stackName) => {
      if (stackName === 'novelverse-04-compute-edge') {
        return {
          EcsClusterName: 'novelverse-cluster',
          FrontendServiceName: 'novelverse-frontend',
          BackendServiceName: 'novelverse-backend',
          WorkerServiceName: 'novelverse-worker',
          OpenCodeServiceName: 'novelverse-opencode',
          Ec2AutoScalingGroupName: 'novelverse-ecs-ec2-asg',
        };
      }
      return { RdsInstanceId: 'novelverse-postgres' };
    },
    awsJsonFn: () => ({ DBInstances: [{ DBInstanceStatus: rdsStatus }] }),
    runCmd: (cmd, args) => {
      calls.push([cmd, ...args]);
      return { status: 0, stdout: '', stderr: '' };
    },
  });

  await handleResume({ prefix: 'novelverse', region: 'ap-southeast-1', dryRun: false }, makeDeps('stopping'));

  const formatRdsCall = (c) => (c[2] === 'wait' ? c.slice(1, 4).join(' ') : c.slice(1, 3).join(' '));
  const rdsSequence = calls.filter((c) => c[1] === 'rds').map(formatRdsCall);
  assert.deepEqual(rdsSequence, [
    'rds wait db-instance-stopped',
    'rds start-db-instance',
    'rds wait db-instance-available',
  ]);

  const aasCalls = calls.filter((c) => c[1] === 'application-autoscaling' && c[2] === 'register-scalable-target');
  assert.equal(aasCalls.length, 2);
  for (const svc of ['novelverse-frontend', 'novelverse-backend']) {
    const match = aasCalls.find((c) => c.includes(`service/novelverse-cluster/${svc}`));
    assert.ok(match, `expected register-scalable-target restore for ${svc}`);
    assert.equal(match[match.indexOf('--min-capacity') + 1], '1');
    const suspended = JSON.parse(match[match.indexOf('--suspended-state') + 1]);
    assert.deepEqual(suspended, {
      DynamicScalingInSuspended: false,
      DynamicScalingOutSuspended: false,
      ScheduledScalingSuspended: false,
    });
  }

  calls.length = 0;
  await handleResume({ prefix: 'novelverse', region: 'ap-southeast-1', dryRun: false }, makeDeps('starting'));
  const startingSeq = calls.filter((c) => c[1] === 'rds').map(formatRdsCall);
  assert.deepEqual(startingSeq, ['rds wait db-instance-available']);
});

test('emptyS3Bucket passes delete-objects payload via temp file:// JSON and cleans up the temp file afterwards', () => {
  let seenDeleteArg = '';
  let seenPayload = null;
  let tempFilePath = '';

  emptyS3Bucket('novelverse-artifacts-123-ap-southeast-1', 'ap-southeast-1', {
    awsJsonFn: () => ({
      Versions: [{ Key: 'lambda/a.zip', VersionId: 'v1' }],
      DeleteMarkers: [{ Key: 'lambda/b.zip', VersionId: 'v2' }],
      IsTruncated: false,
    }),
    runCmd: (cmd, args) => {
      if (cmd === 'aws' && args[0] === 's3api' && args[1] === 'delete-objects') {
        seenDeleteArg = args[args.indexOf('--delete') + 1];
        assert.equal(seenDeleteArg.startsWith('file://'), true);
        tempFilePath = seenDeleteArg.slice('file://'.length);
        assert.equal(existsSync(tempFilePath), true);
        seenPayload = JSON.parse(readFileSync(tempFilePath, 'utf8'));
      }
      return { status: 0, stdout: '', stderr: '' };
    },
  });

  assert.deepEqual(seenPayload, {
    Objects: [
      { Key: 'lambda/a.zip', VersionId: 'v1' },
      { Key: 'lambda/b.zip', VersionId: 'v2' },
    ],
    Quiet: true,
  });
  assert.equal(existsSync(tempFilePath), false, 'temp delete JSON file must be cleaned up');
});

test('ensureEcsAutoScalingServiceLinkedRole creates role, treats existing role as no-op, and throws on unexpected error', () => {
  const created = ensureEcsAutoScalingServiceLinkedRole({
    runCmd: (cmd, args) => {
      assert.equal(cmd, 'aws');
      assert.deepEqual(args, [
        'iam',
        'create-service-linked-role',
        '--aws-service-name',
        'ecs.application-autoscaling.amazonaws.com',
      ]);
      return { status: 0, stdout: '{}', stderr: '' };
    },
  });
  assert.deepEqual(created, { created: true });

  const existing = ensureEcsAutoScalingServiceLinkedRole({
    runCmd: () => ({
      status: 254,
      stdout: '',
      stderr: 'An error occurred (InvalidInput) when calling the CreateServiceLinkedRole operation: Service role name AWSServiceRoleForApplicationAutoScaling_ECSService has been taken in this account.',
    }),
  });
  assert.deepEqual(existing, { created: false });

  assert.throws(
    () =>
      ensureEcsAutoScalingServiceLinkedRole({
        runCmd: () => ({ status: 254, stdout: '', stderr: 'AccessDenied' }),
      }),
    /AccessDenied/,
  );
});

test('withIsolatedDockerConfig writes scoped auths without credsStore and cleans up after completion', () => {
  let seenConfigDir = '';
  let seenConfigJson = null;

  const result = withIsolatedDockerConfig(
    (dockerEnv, dir) => {
      seenConfigDir = dir;
      assert.equal(dockerEnv.DOCKER_CONFIG, dir);
      seenConfigJson = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8'));
      return 'ok';
    },
    { registryHost: '123.dkr.ecr.ap-southeast-1.amazonaws.com', password: 'secret-ecr-token' },
  );

  assert.equal(result, 'ok');
  assert.deepEqual(seenConfigJson, {
    auths: {
      '123.dkr.ecr.ap-southeast-1.amazonaws.com': {
        auth: Buffer.from('AWS:secret-ecr-token', 'utf8').toString('base64'),
      },
    },
    credHelpers: {
      '123.dkr.ecr.ap-southeast-1.amazonaws.com': '',
    },
  });
  assert.equal(existsSync(seenConfigDir), false);
});

test('upsertCloudFormationStack invokes onNoUpdates on CFN no-op update and preserves outputs', () => {
  const noOpCallbacks = [];
  const calls = [];
  const outputs = upsertCloudFormationStack({
    stackName: 'novelverse-04-compute-edge',
    templatePath: 'infra/aws/04-compute-edge.yaml',
    parametersObj: { Prefix: 'novelverse' },
    region: 'ap-southeast-1',
    onNoUpdates: (name) => noOpCallbacks.push(name),
    describeStackFn: () => ({ StackName: 'novelverse-04-compute-edge', StackStatus: 'UPDATE_COMPLETE' }),
    getStackOutputsFn: () => ({ EcsClusterName: 'novelverse-cluster', FrontendServiceName: 'novelverse-frontend' }),
    runCmd: (cmd, args) => {
      calls.push([cmd, ...args]);
      return {
        status: 254,
        stdout: '',
        stderr: 'An error occurred (ValidationError) when calling the UpdateStack operation: No updates are to be performed.',
      };
    },
  });

  assert.deepEqual(noOpCallbacks, ['novelverse-04-compute-edge']);
  assert.deepEqual(outputs, {
    EcsClusterName: 'novelverse-cluster',
    FrontendServiceName: 'novelverse-frontend',
  });
  assert.equal(calls.some((c) => c[2] === 'wait'), false);

  const updatedCallbacks = [];
  const updatedCalls = [];
  upsertCloudFormationStack({
    stackName: 'novelverse-04-compute-edge',
    templatePath: 'infra/aws/04-compute-edge.yaml',
    parametersObj: { Prefix: 'novelverse' },
    region: 'ap-southeast-1',
    onNoUpdates: (name) => updatedCallbacks.push(name),
    describeStackFn: () => ({ StackName: 'novelverse-04-compute-edge', StackStatus: 'UPDATE_COMPLETE' }),
    getStackOutputsFn: () => ({ EcsClusterName: 'novelverse-cluster' }),
    runCmd: (cmd, args) => {
      updatedCalls.push([cmd, ...args]);
      return { status: 0, stdout: '{}', stderr: '' };
    },
  });
  assert.deepEqual(updatedCallbacks, []);
  assert.equal(updatedCalls.some((c) => c[2] === 'wait'), true);
});

test('forceEcsDeployments forces new deployment for each ECS service and skips empty lists', () => {
  const calls = [];
  forceEcsDeployments({
    clusterName: 'novelverse-cluster',
    services: ['novelverse-frontend', 'novelverse-backend'],
    region: 'ap-southeast-1',
    runCmd: (cmd, args) => {
      calls.push([cmd, ...args]);
      return { status: 0, stdout: '', stderr: '' };
    },
  });

  assert.deepEqual(calls, [
    [
      'aws',
      'ecs',
      'update-service',
      '--cluster',
      'novelverse-cluster',
      '--service',
      'novelverse-frontend',
      '--force-new-deployment',
      '--region',
      'ap-southeast-1',
    ],
    [
      'aws',
      'ecs',
      'update-service',
      '--cluster',
      'novelverse-cluster',
      '--service',
      'novelverse-backend',
      '--force-new-deployment',
      '--region',
      'ap-southeast-1',
    ],
  ]);

  const emptyCalls = [];
  forceEcsDeployments({
    clusterName: 'novelverse-cluster',
    services: [],
    region: 'ap-southeast-1',
    runCmd: (cmd, args) => {
      emptyCalls.push([cmd, ...args]);
      return { status: 0, stdout: '', stderr: '' };
    },
  });
  assert.deepEqual(emptyCalls, []);
});

test('handleTeardown stops CloudTrail logging before emptying CloudTrail S3 bucket for 04-compute-edge', async () => {
  const events = [];
  await handleTeardown(
    { prefix: 'novelverse', region: 'ap-southeast-1', yes: true, dryRun: false },
    {
      awsJsonFn: () => ({ Account: '123456789012' }),
      describeStackFn: (stackName) =>
        stackName === 'novelverse-04-compute-edge'
          ? { StackName: stackName, StackStatus: 'UPDATE_COMPLETE' }
          : null,
      getStackOutputsFn: () => ({}),
      emptyS3BucketFn: (bucketName, region) => {
        events.push(['empty-s3', bucketName, region]);
      },
      emptyEcrRepositoriesFn: () => {
        events.push(['empty-ecr']);
      },
      runCmd: (cmd, args, opts) => {
        events.push([cmd, ...args, opts?.allowFailure === true ? 'allowFailure' : 'strict']);
        return { status: 0, stdout: '', stderr: '' };
      },
    },
  );

  assert.deepEqual(events, [
    [
      'aws',
      'cloudtrail',
      'stop-logging',
      '--name',
      'novelverse-trail',
      '--region',
      'ap-southeast-1',
      'allowFailure',
    ],
    ['empty-s3', 'novelverse-cloudtrail-123456789012-ap-southeast-1', 'ap-southeast-1'],
    [
      'aws',
      'cloudformation',
      'delete-stack',
      '--stack-name',
      'novelverse-04-compute-edge',
      '--region',
      'ap-southeast-1',
      'strict',
    ],
    [
      'aws',
      'cloudformation',
      'wait',
      'stack-delete-complete',
      '--stack-name',
      'novelverse-04-compute-edge',
      '--region',
      'ap-southeast-1',
      'strict',
    ],
  ]);
});

test('handleHibernate snapshots RDS, deletes 04/02/01 stacks, preserves 03/00 stacks, and prunes untagged ECR', async () => {
  const events = [];
  const res = await handleHibernate(
    {
      prefix: 'novelverse',
      region: 'ap-southeast-1',
      yes: true,
      dryRun: false,
      snapshotId: 'snap-test-1',
    },
    {
      awsJsonFn: (args) => {
        if (args[0] === 'sts') return { Account: '123456789012' };
        if (args[0] === 'rds' && args[1] === 'describe-db-snapshots') {
          return { DBSnapshots: [{ Status: 'available' }] };
        }
        return {};
      },
      getStackOutputsFn: (stackName) =>
        stackName === 'novelverse-02-data' ? { RdsInstanceId: 'novelverse-postgres' } : {},
      describeStackFn: (stackName) => ({ StackName: stackName, StackStatus: 'UPDATE_COMPLETE' }),
      emptyS3BucketFn: (bucketName, region) => {
        events.push(['empty-s3', bucketName, region]);
      },
      pruneUntaggedEcrFn: (prefix, region) => {
        events.push(['prune-ecr', prefix, region]);
      },
      runCmd: (cmd, args) => {
        events.push([cmd, ...args]);
        return { status: 0, stdout: '', stderr: '' };
      },
    },
  );

  assert.equal(res.snapshotId, 'snap-test-1');
  assert.deepEqual(events, [
    ['aws', 'cloudtrail', 'stop-logging', '--name', 'novelverse-trail', '--region', 'ap-southeast-1'],
    ['empty-s3', 'novelverse-cloudtrail-123456789012-ap-southeast-1', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'delete-stack', '--stack-name', 'novelverse-04-compute-edge', '--region', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'wait', 'stack-delete-complete', '--stack-name', 'novelverse-04-compute-edge', '--region', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'delete-stack', '--stack-name', 'novelverse-02-data', '--region', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'wait', 'stack-delete-complete', '--stack-name', 'novelverse-02-data', '--region', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'delete-stack', '--stack-name', 'novelverse-01-network', '--region', 'ap-southeast-1'],
    ['aws', 'cloudformation', 'wait', 'stack-delete-complete', '--stack-name', 'novelverse-01-network', '--region', 'ap-southeast-1'],
    ['prune-ecr', 'novelverse', 'ap-southeast-1'],
  ]);
});

