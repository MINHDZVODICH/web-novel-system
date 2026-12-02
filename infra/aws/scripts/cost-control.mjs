import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TEARDOWN_STACK_ORDER,
  awsJson,
  describeStack,
  getStackName,
  getStackOutputs,
  parseCliArgs,
  runCommand,
} from './deploy-lib.mjs';

function printHelp() {
  console.log(`Usage: node infra/aws/scripts/cost-control.mjs --action <pause|resume|hibernate|teardown> [options]

Options:
  --action <pause|resume|hibernate|teardown>  Required operation to execute
  --region <aws-region>                       AWS region (default: AWS_REGION or ap-southeast-1)
  --prefix <name>                             Resource prefix (default: novelverse)
  --snapshot-id <id>                          Optional RDS snapshot ID to create or reuse during hibernate
  --yes                                       Required confirmation flag for destructive hibernate/teardown
  --dry-run                                   Print planned AWS operations without executing them
  -h, --help                                  Show this help message
`);
}

function getRdsStatus(rdsInstanceId, region, awsJsonFn = awsJson) {
  const res = awsJsonFn(
    ['rds', 'describe-db-instances', '--db-instance-identifier', rdsInstanceId],
    { region, allowFailure: true },
  );
  return res?.DBInstances?.[0]?.DBInstanceStatus || null;
}

function setEcsAutoScalingState({ clusterName, services, minCapacity, suspended, region, runCmd = runCommand }) {
  if (!clusterName) return;
  const suspendedState = JSON.stringify({
    DynamicScalingInSuspended: suspended,
    DynamicScalingOutSuspended: suspended,
    ScheduledScalingSuspended: suspended,
  });

  for (const service of services) {
    const resourceId = `service/${clusterName}/${service}`;
    console.log(
      `[autoscaling] Updating ${resourceId} (minCapacity=${minCapacity}, suspended=${suspended})...`,
    );
    const res = runCmd(
      'aws',
      [
        'application-autoscaling',
        'register-scalable-target',
        '--service-namespace',
        'ecs',
        '--scalable-dimension',
        'ecs:service:DesiredCount',
        '--resource-id',
        resourceId,
        '--min-capacity',
        String(minCapacity),
        '--suspended-state',
        suspendedState,
        '--region',
        region,
      ],
      { allowFailure: true },
    );
    if (res.status !== 0) {
      const detail = (res.stderr || res.stdout || '').trim();
      if (/ObjectNotFoundException|not found|not registered/i.test(detail)) {
        console.log(`[autoscaling] Scalable target ${resourceId} not registered; skipping.`);
        continue;
      }
      throw new Error(`register-scalable-target failed for ${resourceId}: ${detail || `exit ${res.status}`}`);
    }
  }
}

export function emptyS3Bucket(bucketName, region, { runCmd = runCommand, awsJsonFn = awsJson } = {}) {
  if (!bucketName) return;
  const head = runCmd('aws', ['s3api', 'head-bucket', '--bucket', bucketName, '--region', region], {
    allowFailure: true,
  });
  if (head.status !== 0) {
    console.log(`[s3] Bucket ${bucketName} does not exist or is inaccessible; skipping empty.`);
    return;
  }

  console.log(`[s3] Emptying all object versions and delete markers from ${bucketName}...`);
  let keyMarker;
  let versionIdMarker;
  let isTruncated = false;
  do {
    const args = ['s3api', 'list-object-versions', '--bucket', bucketName, '--no-paginate', '--max-keys', '1000'];
    if (keyMarker) args.push('--key-marker', keyMarker);
    if (versionIdMarker) args.push('--version-id-marker', versionIdMarker);
    const page = awsJsonFn(args, { region });
    const objects = [
      ...(page?.Versions || []).map((v) => ({ Key: v.Key, VersionId: v.VersionId })),
      ...(page?.DeleteMarkers || []).map((d) => ({ Key: d.Key, VersionId: d.VersionId })),
    ];
    if (objects.length > 0) {
      const tempDir = mkdtempSync(join(tmpdir(), 'novelverse-s3del-'));
      const deletePath = join(tempDir, 'delete.json');
      try {
        writeFileSync(deletePath, JSON.stringify({ Objects: objects, Quiet: true }), 'utf8');
        runCmd('aws', [
          's3api',
          'delete-objects',
          '--bucket',
          bucketName,
          '--delete',
          `file://${deletePath}`,
          '--region',
          region,
        ]);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    }
    isTruncated = Boolean(page?.IsTruncated);
    keyMarker = page?.NextKeyMarker;
    versionIdMarker = page?.NextVersionIdMarker;
  } while (isTruncated);
}

function emptyEcrRepositories(prefix, region, { runCmd = runCommand, awsJsonFn = awsJson } = {}) {
  for (const suffix of ['frontend', 'backend', 'opencode', 'ssm-sync']) {
    const repoName = `${prefix}/${suffix}`;
    const listRes = awsJsonFn(['ecr', 'list-images', '--repository-name', repoName], {
      region,
      allowFailure: true,
    });
    const imageIds = listRes?.imageIds || [];
    if (imageIds.length === 0) {
      continue;
    }
    console.log(`[ecr] Deleting ${imageIds.length} image(s) from ${repoName}...`);
    for (let i = 0; i < imageIds.length; i += 100) {
      const chunk = imageIds.slice(i, i + 100);
      runCmd('aws', [
        'ecr',
        'batch-delete-image',
        '--repository-name',
        repoName,
        '--image-ids',
        JSON.stringify(chunk),
        '--region',
        region,
      ]);
    }
  }
}

export async function handlePause(
  { prefix, region, dryRun },
  {
    runCmd = runCommand,
    awsJsonFn = awsJson,
    getStackOutputsFn = getStackOutputs,
  } = {},
) {
  const edgeStack = getStackName(prefix, '04-compute-edge');
  const dataStack = getStackName(prefix, '02-data');

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      action: 'pause',
      region,
      prefix,
      steps: [
        `Suspend Application Auto Scaling and set min-capacity=0 for frontend & backend in ${edgeStack}`,
        `Scale ECS services in ${edgeStack} (frontend, backend, worker, opencode) to desiredCount=0`,
        `Update ASG in ${edgeStack} to min-size=0, desired-capacity=0`,
        `Stop RDS instance from ${dataStack} if status is available`,
      ],
    }, null, 2));
    return;
  }

  const edgeOut = getStackOutputsFn(edgeStack, region);
  const dataOut = getStackOutputsFn(dataStack, region);

  const autoScaledServices = [
    edgeOut.FrontendServiceName,
    edgeOut.BackendServiceName,
  ].filter(Boolean);
  setEcsAutoScalingState({
    clusterName: edgeOut.EcsClusterName,
    services: autoScaledServices,
    minCapacity: 0,
    suspended: true,
    region,
    runCmd,
  });

  const services = [
    edgeOut.FrontendServiceName,
    edgeOut.BackendServiceName,
    edgeOut.WorkerServiceName,
    edgeOut.OpenCodeServiceName,
  ].filter(Boolean);

  for (const service of services) {
    console.log(`[ecs] Scaling ${service} down to 0...`);
    runCmd('aws', [
      'ecs',
      'update-service',
      '--cluster',
      edgeOut.EcsClusterName,
      '--service',
      service,
      '--desired-count',
      '0',
      '--region',
      region,
    ]);
  }

  if (edgeOut.Ec2AutoScalingGroupName) {
    console.log(`[asg] Scaling ${edgeOut.Ec2AutoScalingGroupName} down to min=0, desired=0...`);
    runCmd('aws', [
      'autoscaling',
      'update-auto-scaling-group',
      '--auto-scaling-group-name',
      edgeOut.Ec2AutoScalingGroupName,
      '--min-size',
      '0',
      '--desired-capacity',
      '0',
      '--region',
      region,
    ]);
  }

  if (dataOut.RdsInstanceId) {
    const status = getRdsStatus(dataOut.RdsInstanceId, region, awsJsonFn);
    if (status === 'available') {
      console.log(`[rds] Stopping DB instance ${dataOut.RdsInstanceId}...`);
      runCmd('aws', [
        'rds',
        'stop-db-instance',
        '--db-instance-identifier',
        dataOut.RdsInstanceId,
        '--region',
        region,
      ]);
    } else {
      console.log(`[rds] Skipping stop for ${dataOut.RdsInstanceId} (status=${status}).`);
    }
  }

  console.log('[cost-control] Pause complete. Note: NAT Gateway, ALB, and ElastiCache remain provisioned; use teardown to eliminate all hourly charges.');
}

export async function handleResume(
  { prefix, region, dryRun },
  {
    runCmd = runCommand,
    awsJsonFn = awsJson,
    getStackOutputsFn = getStackOutputs,
  } = {},
) {
  const edgeStack = getStackName(prefix, '04-compute-edge');
  const dataStack = getStackName(prefix, '02-data');

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      action: 'resume',
      region,
      prefix,
      steps: [
        `Start RDS instance from ${dataStack} (waiting db-instance-stopped first if stopping) and wait db-instance-available`,
        `Restore ASG in ${edgeStack} to min-size=1, desired-capacity=1`,
        `Scale ECS services (frontend, backend, worker, opencode) back to desiredCount=1, restore Application Auto Scaling min-capacity=1, and wait services-stable`,
      ],
    }, null, 2));
    return;
  }

  const edgeOut = getStackOutputsFn(edgeStack, region);
  const dataOut = getStackOutputsFn(dataStack, region);

  if (dataOut.RdsInstanceId) {
    let status = getRdsStatus(dataOut.RdsInstanceId, region, awsJsonFn);
    if (status === 'stopping') {
      console.log(`[rds] DB instance ${dataOut.RdsInstanceId} is stopping; waiting for db-instance-stopped...`);
      runCmd(
        'aws',
        ['rds', 'wait', 'db-instance-stopped', '--db-instance-identifier', dataOut.RdsInstanceId, '--region', region],
        { inherit: true },
      );
      status = 'stopped';
    }
    if (status === 'stopped') {
      console.log(`[rds] Starting DB instance ${dataOut.RdsInstanceId}...`);
      runCmd('aws', [
        'rds',
        'start-db-instance',
        '--db-instance-identifier',
        dataOut.RdsInstanceId,
        '--region',
        region,
      ]);
    }
    if (status !== 'available') {
      console.log(`[rds] Waiting for ${dataOut.RdsInstanceId} to become available...`);
      runCmd(
        'aws',
        ['rds', 'wait', 'db-instance-available', '--db-instance-identifier', dataOut.RdsInstanceId, '--region', region],
        { inherit: true },
      );
    }
  }

  if (edgeOut.Ec2AutoScalingGroupName) {
    console.log(`[asg] Restoring ${edgeOut.Ec2AutoScalingGroupName} to min=1, desired=1...`);
    runCmd('aws', [
      'autoscaling',
      'update-auto-scaling-group',
      '--auto-scaling-group-name',
      edgeOut.Ec2AutoScalingGroupName,
      '--min-size',
      '1',
      '--desired-capacity',
      '1',
      '--region',
      region,
    ]);
  }

  const services = [
    edgeOut.FrontendServiceName,
    edgeOut.BackendServiceName,
    edgeOut.WorkerServiceName,
    edgeOut.OpenCodeServiceName,
  ].filter(Boolean);

  for (const service of services) {
    console.log(`[ecs] Scaling ${service} back to 1...`);
    runCmd('aws', [
      'ecs',
      'update-service',
      '--cluster',
      edgeOut.EcsClusterName,
      '--service',
      service,
      '--desired-count',
      '1',
      '--region',
      region,
    ]);
  }

  const autoScaledServices = [
    edgeOut.FrontendServiceName,
    edgeOut.BackendServiceName,
  ].filter(Boolean);
  setEcsAutoScalingState({
    clusterName: edgeOut.EcsClusterName,
    services: autoScaledServices,
    minCapacity: 1,
    suspended: false,
    region,
    runCmd,
  });

  if (services.length > 0 && edgeOut.EcsClusterName) {
    console.log('[ecs] Waiting for services to stabilize...');
    runCmd(
      'aws',
      ['ecs', 'wait', 'services-stable', '--cluster', edgeOut.EcsClusterName, '--services', ...services, '--region', region],
      { inherit: true },
    );
  }

  console.log('[cost-control] Resume complete.');
}

function deleteCloudTrailAndBucket({ prefix, accountId, region, runCmd, emptyS3BucketFn }) {
  console.log(`[cloudtrail] Stopping logging for ${prefix}-trail before emptying CloudTrail bucket...`);
  runCmd(
    'aws',
    ['cloudtrail', 'stop-logging', '--name', `${prefix}-trail`, '--region', region],
    { allowFailure: true },
  );
  if (accountId) {
    emptyS3BucketFn(`${prefix}-cloudtrail-${accountId}-${region}`, region);
  }
}

function pruneUntaggedEcrImages(prefix, region, { runCmd = runCommand, awsJsonFn = awsJson } = {}) {
  for (const suffix of ['frontend', 'backend', 'opencode', 'ssm-sync']) {
    const repoName = `${prefix}/${suffix}`;
    const listRes = awsJsonFn(
      ['ecr', 'list-images', '--repository-name', repoName, '--filter', 'tagStatus=UNTAGGED'],
      { region, allowFailure: true },
    );
    const imageIds = (listRes?.imageIds || []).map((img) => ({ imageDigest: img.imageDigest })).filter((img) => img.imageDigest);
    if (imageIds.length === 0) {
      continue;
    }
    console.log(`[ecr] Pruning ${imageIds.length} untagged image(s) from ${repoName}...`);
    for (let i = 0; i < imageIds.length; i += 100) {
      const chunk = imageIds.slice(i, i + 100);
      runCmd('aws', [
        'ecr',
        'batch-delete-image',
        '--repository-name',
        repoName,
        '--image-ids',
        JSON.stringify(chunk),
        '--region',
        region,
      ]);
    }
  }
}

export async function handleHibernate(
  { prefix, region, yes, dryRun, snapshotId },
  {
    runCmd = runCommand,
    awsJsonFn = awsJson,
    describeStackFn = describeStack,
    getStackOutputsFn = getStackOutputs,
    emptyS3BucketFn = (bucketName, reg) => emptyS3Bucket(bucketName, reg, { runCmd, awsJsonFn }),
    pruneUntaggedEcrFn = (pfx, reg) => pruneUntaggedEcrImages(pfx, reg, { runCmd, awsJsonFn }),
  } = {},
) {
  if (!yes && !dryRun) {
    throw new Error('Hibernate deletes compute/network/cache stacks while retaining RDS snapshot, MediaBucket, and ECR. Pass --yes to confirm.');
  }

  const hibernateStackOrder = ['04-compute-edge', '02-data', '01-network'];
  const stackNames = hibernateStackOrder.map((s) => getStackName(prefix, s));
  const targetSnapshotId = snapshotId || `${prefix}-postgres-hibernate-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      action: 'hibernate',
      region,
      prefix,
      snapshotId: targetSnapshotId,
      stackDeleteOrder: stackNames,
      preservedStacks: [getStackName(prefix, '03-media'), getStackName(prefix, '00-registry')],
      steps: [
        `Ensure RDS DB is available and create manual snapshot '${targetSnapshotId}'`,
        `Stop CloudTrail logging (${prefix}-trail) and empty CloudTrail bucket before deleting 04-compute-edge`,
        `Delete stacks ${stackNames.join(' -> ')} (removes NAT Gateway, ALB, ElastiCache Redis, ECS, EC2, CFN secrets)`,
        'Prune untagged ECR digests while keeping :latest and :seed images intact',
      ],
    }, null, 2));
    return { snapshotId: targetSnapshotId };
  }

  const identity = awsJsonFn(['sts', 'get-caller-identity'], { region });
  const accountId = identity?.Account;
  const dataOut = getStackOutputsFn(getStackName(prefix, '02-data'), region);

  if (dataOut.RdsInstanceId) {
    const existingSnap = awsJsonFn(
      ['rds', 'describe-db-snapshots', '--db-snapshot-identifier', targetSnapshotId],
      { region, allowFailure: true },
    );
    const snapStatus = existingSnap?.DBSnapshots?.[0]?.Status;
    if (snapStatus === 'available') {
      console.log(`[rds] Reusing existing available manual snapshot ${targetSnapshotId}.`);
    } else {
      let dbStatus = getRdsStatus(dataOut.RdsInstanceId, region, awsJsonFn);
      if (dbStatus === 'stopping') {
        console.log(`[rds] Waiting for ${dataOut.RdsInstanceId} to finish stopping before starting for snapshot...`);
        runCmd('aws', ['rds', 'wait', 'db-instance-stopped', '--db-instance-identifier', dataOut.RdsInstanceId, '--region', region], { inherit: true });
        dbStatus = 'stopped';
      }
      if (dbStatus === 'stopped') {
        console.log(`[rds] Starting ${dataOut.RdsInstanceId} to capture consistent manual snapshot...`);
        runCmd('aws', ['rds', 'start-db-instance', '--db-instance-identifier', dataOut.RdsInstanceId, '--region', region]);
      }
      if (dbStatus !== 'available') {
        runCmd('aws', ['rds', 'wait', 'db-instance-available', '--db-instance-identifier', dataOut.RdsInstanceId, '--region', region], { inherit: true });
      }
      if (!snapStatus) {
        console.log(`[rds] Creating manual DB snapshot ${targetSnapshotId}...`);
        runCmd('aws', [
          'rds',
          'create-db-snapshot',
          '--db-instance-identifier',
          dataOut.RdsInstanceId,
          '--db-snapshot-identifier',
          targetSnapshotId,
          '--region',
          region,
        ]);
      }
      console.log(`[rds] Waiting for snapshot ${targetSnapshotId} to become available...`);
      runCmd('aws', ['rds', 'wait', 'db-snapshot-available', '--db-snapshot-identifier', targetSnapshotId, '--region', region], { inherit: true });
    }
  }

  for (const suffix of hibernateStackOrder) {
    const stackName = getStackName(prefix, suffix);
    const existing = describeStackFn(stackName, region);
    if (!existing) {
      console.log(`[cfn] ${stackName} does not exist; skipping.`);
      continue;
    }
    if (suffix === '04-compute-edge') {
      deleteCloudTrailAndBucket({ prefix, accountId, region, runCmd, emptyS3BucketFn });
    }
    console.log(`[cfn] Deleting stack ${stackName}...`);
    runCmd('aws', ['cloudformation', 'delete-stack', '--stack-name', stackName, '--region', region]);
    console.log(`[cfn] Waiting for ${stackName} deletion...`);
    runCmd('aws', ['cloudformation', 'wait', 'stack-delete-complete', '--stack-name', stackName, '--region', region], {
      inherit: true,
    });
  }

  pruneUntaggedEcrFn(prefix, region);
  console.log(`[cost-control] Hibernate complete. Preserved snapshot='${targetSnapshotId}', 03-media, and 00-registry.`);
  return { snapshotId: targetSnapshotId };
}

export async function handleTeardown(
  { prefix, region, yes, dryRun },
  {
    runCmd = runCommand,
    awsJsonFn = awsJson,
    describeStackFn = describeStack,
    getStackOutputsFn = getStackOutputs,
    emptyS3BucketFn = (bucketName, reg) => emptyS3Bucket(bucketName, reg, { runCmd, awsJsonFn }),
    emptyEcrRepositoriesFn = (pfx, reg) => emptyEcrRepositories(pfx, reg, { runCmd, awsJsonFn }),
  } = {},
) {
  if (!yes && !dryRun) {
    throw new Error('Teardown is destructive. Pass --yes to confirm deleting all CloudFormation stacks.');
  }

  const stackNames = TEARDOWN_STACK_ORDER.map((s) => getStackName(prefix, s));
  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      action: 'teardown',
      region,
      prefix,
      stackDeleteOrder: stackNames,
      preCleanup: [
        `Stop CloudTrail logging (${prefix}-trail) and empty CloudTrail S3 bucket before deleting 04-compute-edge`,
        'Empty Artifacts S3 bucket and ECR repositories before deleting 00-registry',
        'Note: MediaBucket in 03-media has DeletionPolicy: Retain and will be preserved unless emptied/deleted manually',
      ],
    }, null, 2));
    return;
  }

  const identity = awsJsonFn(['sts', 'get-caller-identity'], { region });
  const accountId = identity?.Account;
  const mediaOut = getStackOutputsFn(getStackName(prefix, '03-media'), region);
  const regOut = getStackOutputsFn(getStackName(prefix, '00-registry'), region);

  for (const suffix of TEARDOWN_STACK_ORDER) {
    const stackName = getStackName(prefix, suffix);
    const existing = describeStackFn(stackName, region);
    if (!existing) {
      console.log(`[cfn] ${stackName} does not exist; skipping.`);
      continue;
    }

    if (suffix === '04-compute-edge') {
      deleteCloudTrailAndBucket({ prefix, accountId, region, runCmd, emptyS3BucketFn });
    }
    if (suffix === '00-registry') {
      emptyS3BucketFn(regOut.ArtifactsBucketName || `${prefix}-artifacts-${accountId}-${region}`, region);
      emptyEcrRepositoriesFn(prefix, region);
    }

    console.log(`[cfn] Deleting stack ${stackName}...`);
    runCmd('aws', ['cloudformation', 'delete-stack', '--stack-name', stackName, '--region', region]);
    console.log(`[cfn] Waiting for ${stackName} deletion...`);
    runCmd('aws', ['cloudformation', 'wait', 'stack-delete-complete', '--stack-name', stackName, '--region', region], {
      inherit: true,
    });
  }

  if (mediaOut.MediaBucketName) {
    console.log(
      `[cost-control] Retained MediaBucket (DeletionPolicy: Retain): s3://${mediaOut.MediaBucketName} — empty and delete manually if no longer needed.`,
    );
  }
  console.log('[cost-control] Teardown complete.');
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const action = String(args.action || '');
  const region = String(args.region || process.env.AWS_REGION || 'ap-southeast-1');
  const prefix = String(args.prefix || 'novelverse');
  const snapshotId = String(args['snapshot-id'] || '');
  const yes = Boolean(args.yes);
  const dryRun = Boolean(args['dry-run']);

  if (!['pause', 'resume', 'hibernate', 'teardown'].includes(action)) {
    printHelp();
    throw new Error(`Invalid or missing --action '${action}'. Must be one of: pause, resume, hibernate, teardown.`);
  }

  if (action === 'pause') {
    await handlePause({ prefix, region, dryRun });
  } else if (action === 'resume') {
    await handleResume({ prefix, region, dryRun });
  } else if (action === 'hibernate') {
    await handleHibernate({ prefix, region, yes, dryRun, snapshotId });
  } else {
    await handleTeardown({ prefix, region, yes, dryRun });
  }
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().catch((err) => {
    console.error(`[cost-control] ERROR: ${err.message}`);
    process.exit(1);
  });
}
