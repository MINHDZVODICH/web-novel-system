import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  TEMPLATE_FILES,
  parseCfnYaml,
  validateParsedTemplates,
  validateTemplates,
} from './validate-templates.mjs';

const INFRA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function parseCfnYamlFromDisk(file) {
  return parseCfnYaml(readFileSync(resolve(INFRA_DIR, file), 'utf8'), file);
}

test('parseCfnYaml handles all CloudFormation short-tags cleanly', () => {
  const parsed = parseCfnYaml(`
AWSTemplateFormatVersion: '2010-09-09'
Description: Tag check
Parameters:
  Env: { Type: String }
Conditions:
  IsProd: !Equals [!Ref Env, prod]
  NotProd: !Not [!Condition IsProd]
  Both: !And [!Condition IsProd, !Or [!Equals [!Ref Env, prod], !Equals [!Ref Env, stage]]]
Mappings:
  SizeMap:
    prod: { Cpu: '512' }
Resources:
  Bucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub ['\${Prefix}-bkt', { Prefix: !Ref Env }]
      Tags:
        - Key: Combined
          Value: !Join ['-', [!FindInMap [SizeMap, prod, Cpu], !Select [0, !Split [',', 'a,b']], !GetAZs '']]
      Domain: !GetAtt Bucket.RegionalDomainName
      DomainList: !GetAtt [Bucket, Arn]
      Extra: !If [IsProd, !Base64 'hello', !Cidr ['10.20.0.0/16', 2, 8]]
`);
  assert.equal(parsed.Conditions.IsProd['Fn::Equals'][0].Ref, 'Env');
  assert.deepEqual(parsed.Resources.Bucket.Properties.Domain['Fn::GetAtt'], ['Bucket', 'RegionalDomainName']);
  assert.deepEqual(parsed.Resources.Bucket.Properties.DomainList['Fn::GetAtt'], ['Bucket', 'Arn']);
  assert.equal(parsed.Resources.Bucket.Properties.BucketName['Fn::Sub'][0], '${Prefix}-bkt');
  assert.equal(parsed.Resources.Bucket.Properties.Extra['Fn::If'][1]['Fn::Base64'], 'hello');
});

test('all 5 CloudFormation templates exist and pass structural + cross-stack invariants', () => {
  const result = validateTemplates(INFRA_DIR);
  assert.equal(
    result.valid,
    true,
    `Expected all 5 templates (${TEMPLATE_FILES.join(', ')}) to pass, got errors:\n${result.errors.join('\n')}`,
  );
  assert.deepEqual(result.errors, []);
});

test('validateParsedTemplates rejects Export/Fn::ImportValue, open DataSG, public MediaBucket, and unauthenticated ALB rules', () => {
  const baseline = {};
  for (const file of TEMPLATE_FILES) {
    baseline[file] = parseCfnYamlFromDisk(file);
  }
  const mutated = structuredClone(baseline);
  mutated['01-network.yaml'].Outputs.VpcId.Export = { Name: 'BadExport' };
  mutated['01-network.yaml'].Resources.DataSG.Properties.SecurityGroupIngress.push({
    IpProtocol: 'tcp',
    FromPort: 5432,
    ToPort: 5432,
    CidrIp: '0.0.0.0/0',
  });
  mutated['03-media.yaml'].Resources.MediaBucket.Properties.PublicAccessBlockConfiguration.BlockPublicAcls = false;
  mutated['04-compute-edge.yaml'].Resources.HttpListener.Properties.DefaultActions[0].FixedResponseConfig.StatusCode = '200';
  mutated['04-compute-edge.yaml'].Resources.Ec2LaunchTemplate.Properties.LaunchTemplateData.BlockDeviceMappings[0].Ebs.Encrypted = false;

  const res = validateParsedTemplates(mutated);
  assert.equal(res.valid, false);
  const joined = res.errors.join('\n');
  assert.match(joined, /Preflight Ruling #6/);
  assert.match(joined, /DataSG.*0\.0\.0\.0\/0/);
  assert.match(joined, /BlockPublicAcls/);
  assert.match(joined, /403/);
  assert.match(joined, /Encrypted/i);
});

test('validateParsedTemplates rejects BackupRetentionPeriod 0, NaN/unknown Ref, and Ref parameter with MinValue < 1', () => {
  const baseline = {};
  for (const file of TEMPLATE_FILES) {
    baseline[file] = parseCfnYamlFromDisk(file);
  }

  // 1. Literal 0
  const zeroLiteral = structuredClone(baseline);
  zeroLiteral['02-data.yaml'].Resources.DbInstance.Properties.BackupRetentionPeriod = 0;
  const zeroRes = validateParsedTemplates(zeroLiteral);
  assert.equal(zeroRes.valid, false);
  assert.match(zeroRes.errors.join('\n'), /BackupRetentionPeriod must be >= 1/);

  // 2. Non-numeric / NaN literal
  const nanLiteral = structuredClone(baseline);
  nanLiteral['02-data.yaml'].Resources.DbInstance.Properties.BackupRetentionPeriod = 'invalid';
  const nanRes = validateParsedTemplates(nanLiteral);
  assert.equal(nanRes.valid, false);
  assert.match(nanRes.errors.join('\n'), /BackupRetentionPeriod must be >= 1/);

  // 3. Unknown Ref parameter
  const unknownRef = structuredClone(baseline);
  unknownRef['02-data.yaml'].Resources.DbInstance.Properties.BackupRetentionPeriod = { Ref: 'MissingRetentionParam' };
  const unknownRefRes = validateParsedTemplates(unknownRef);
  assert.equal(unknownRefRes.valid, false);
  assert.match(unknownRefRes.errors.join('\n'), /MissingRetentionParam.*Default >= 1 and MinValue >= 1/);

  // 4. Ref parameter with MinValue: 0
  const minZeroRef = structuredClone(baseline);
  minZeroRef['02-data.yaml'].Parameters.DbBackupRetentionPeriod.MinValue = 0;
  const minZeroRes = validateParsedTemplates(minZeroRef);
  assert.equal(minZeroRes.valid, false);
  assert.match(minZeroRes.errors.join('\n'), /DbBackupRetentionPeriod.*Default >= 1 and MinValue >= 1/);

  // 5. Conditional StorageEncrypted must still reject false fallback branch
  const unencSnapshotFallback = structuredClone(baseline);
  unencSnapshotFallback['02-data.yaml'].Resources.DbInstance.Properties.StorageEncrypted = {
    'Fn::If': ['HasDbSnapshot', { Ref: 'AWS::NoValue' }, false],
  };
  const unencRes = validateParsedTemplates(unencSnapshotFallback);
  assert.equal(unencRes.valid, false);
  assert.match(unencRes.errors.join('\n'), /StorageEncrypted must be true/);
});
