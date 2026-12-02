import { open, realpath } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";

const assetRoot = resolve(process.cwd(), "../storage/public/assets");
const contentTypes: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".zip": "application/zip",
};

type RouteContext = { params: Promise<{ file: string[] }> };

async function serveAsset(request: Request, { params }: RouteContext) {
  const { file } = await params;
  const contentType = contentTypes[extname(file.at(-1) ?? "").toLowerCase()];
  if (!contentType || file.some(segment => !/^[\w-][\w.-]*$/.test(segment))) {
    return new Response(null, { status: 404 });
  }

  try {
    const root = await realpath(assetRoot);
    const path = await realpath(resolve(root, ...file));
    const location = relative(root, path);
    if (!location || location === ".." || isAbsolute(location) || location.startsWith(`..${sep}`)) {
      return new Response(null, { status: 404 });
    }

    const asset = await open(path);
    const stat = await asset.stat().catch(async (error: unknown) => {
      await asset.close();
      throw error;
    });
    if (!stat.isFile()) {
      await asset.close();
      return new Response(null, { status: 404 });
    }

    const headers = {
      "Content-Type": contentType,
      "Content-Length": String(stat.size),
      "Last-Modified": stat.mtime.toUTCString(),
      "Cache-Control": "public, max-age=0",
      "X-Content-Type-Options": "nosniff",
    };
    if (request.method === "HEAD") {
      await asset.close();
      return new Response(null, { headers });
    }
    const body = Readable.toWeb(asset.createReadStream()) as ReadableStream<Uint8Array>;
    return new Response(body, { headers });
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EISDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) {
      return new Response(null, { status: 404 });
    }
    throw error;
  }
}

export { serveAsset as GET, serveAsset as HEAD };
