import sharp from "sharp";
import { createHash } from "node:crypto";
export class InvalidCover extends Error {
  constructor() {
    super("Invalid image");
  }
}
export type ImageLimits = {
  maxImageBytes: number;
  maxPixels?: number;
  mimeTypes: readonly string[];
};
export const coverLimits: ImageLimits = {
  maxImageBytes: 5242880,
  mimeTypes: ["image/png", "image/jpeg"],
};
export async function verifyImage(
  bytes: Uint8Array,
  limits: ImageLimits,
) {
  const b = Buffer.from(bytes),
    png = b
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    jpeg = b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255,
    webp =
      b.length >= 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP";
  if (
    !b.length ||
    b.length > limits.maxImageBytes ||
    (!png && !jpeg && !webp)
  )
    throw new InvalidCover();
  try {
    const image = sharp(b, {
      ...(limits.maxPixels === undefined ? {} : { limitInputPixels: limits.maxPixels }),
      failOn: "warning",
      sequentialRead: true,
    });
    const m = await image.metadata(),
      swapped = m.orientation !== undefined && m.orientation >= 5,
      width = (swapped ? m.height : m.width) || 0,
      height = (swapped ? m.width : m.height) || 0;
    const mime = (
      m.format === "jpeg"
        ? "image/jpeg"
        : m.format === "png"
          ? "image/png"
          : m.format === "webp"
            ? "image/webp"
            : ""
    ) as "image/png" | "image/jpeg" | "image/webp";
    if (
      !limits.mimeTypes.includes(mime) ||
      (m.pages || 1) !== 1 ||
      width < 1 ||
      height < 1 ||
      (limits.maxPixels !== undefined && width * height > limits.maxPixels)
    )
      throw new InvalidCover();
    const encoder = image.rotate();
    const output = await (
      mime === "image/png"
        ? encoder.png()
        : mime === "image/webp"
          ? encoder.webp({ quality: 90 })
          : encoder.jpeg({ quality: 90 })
    ).toBuffer();
    if (output.length > limits.maxImageBytes) throw new InvalidCover();
    return {
      bytes: output,
      mime,
      width,
      height,
      checksum: createHash("sha256").update(output).digest("hex"),
    };
  } catch {
    throw new InvalidCover();
  }
}
export const verifyCover = (b: Uint8Array) => verifyImage(b, coverLimits);
export const verifyPage = (b: Uint8Array, limits: ImageLimits) =>
  verifyImage(b, limits);
