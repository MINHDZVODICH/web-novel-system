export type S3ObjectEvent = {
  Records: {
    eventName?: string;
    s3: { object: { key: string; versionId?: string } };
  }[];
};
export type MediaVerificationResult = {
  eventId: string;
  assetId: string;
  sourceKey: string;
  sourceVersionId: string;
  outcome: "ready" | "rejected";
  verifiedKey?: string;
  checksum?: string;
  width?: number;
  height?: number;
  mime?: string;
  sizeBytes?: number;
  errorCode?: string;
};
