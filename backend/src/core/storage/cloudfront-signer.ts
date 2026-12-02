import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import type { AppConfig } from "../../config/env";
export function signMediaUrl(config: AppConfig, key: string, expiresAt: Date) {
  if (!config.mediaDomain || !config.mediaKeyId || !config.mediaPrivateKey)
    throw new Error("Media signing is unavailable");
  const domain = new URL("https://" + config.mediaDomain);
  if (domain.pathname !== "/" || domain.search || domain.hash)
    throw new Error("Invalid media domain");
  return getSignedUrl({
    url: domain.origin + "/" + key.split("/").map(encodeURIComponent).join("/"),
    keyPairId: config.mediaKeyId,
    privateKey: config.mediaPrivateKey,
    dateLessThan: expiresAt.toISOString(),
  });
}
