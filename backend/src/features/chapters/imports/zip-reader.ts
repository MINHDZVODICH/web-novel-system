import { mkdtemp, open, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Inflate } from "fflate";
export type EntryError = { path: string; reason: string };
export class ZipValidationError extends Error {
  readonly entryErrors: EntryError[];
  readonly totalErrors: number;
  constructor(errors: EntryError[]) {
    super(errors[0]?.reason || "Invalid ZIP archive.");
    this.entryErrors = errors.slice(0, 20).map((e) => ({
      path: e.path.replace(/[\x00-\x1f\x7f]/g, "�").slice(0, 1024),
      reason: e.reason,
    }));
    this.totalErrors = errors.length;
  }
}
const fail = (path: string, reason: string): never => {
  throw new ZipValidationError([{ path, reason }]);
};
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function updateCrc(crc: number, b: Uint8Array) {
  for (const v of b) crc = crcTable[(crc ^ v) & 255] ^ (crc >>> 8);
  return crc >>> 0;
}
export const crc32 = (b: Uint8Array) =>
  (updateCrc(0xffffffff, b) ^ 0xffffffff) >>> 0;
export type ZipEntry = {
  name: string;
  compressedSize: number;
  size: number;
  crc: number;
  method: number;
  flags: number;
  offset: number;
  directory: boolean;
  ignored: boolean;
};
export type ZipLimits = {
  maxCompressedBytes: number;
  maxExpandedBytes: number;
  maxEntryBytes: number;
  maxEntries: number;
};
export type ZipEntryBytes = {
  name: string;
  bytes: Uint8Array;
  ignored: boolean;
};
async function read(file: FileHandle, position: number, length: number) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const r = await file.read(
      buffer,
      offset,
      length - offset,
      position + offset,
    );
    if (!r.bytesRead) fail("[archive]", "ZIP data is truncated.");
    offset += r.bytesRead;
  }
  return buffer;
}
function safeName(bytes: Buffer, flags: number) {
  if (bytes.length > 1024)
    fail("[entry]", "ZIP entry name exceeds the size limit.");
  let name: string;
  try {
    if (!(flags & 0x800) && bytes.some((b) => b > 127))
      fail("[entry]", "Save ZIP file names using UTF-8.");
    name = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    fail("[entry]", "Invalid UTF-8 ZIP entry name.");
  }
  if (
    !name! ||
    /[\x00-\x1f\x7f\\]/.test(name!) ||
    name!.startsWith("/") ||
    /^[A-Za-z]:/.test(name!) ||
    name!.split("/").some((p) => p === ".." || p === ".")
  )
    fail(name!, "Unsafe ZIP entry path.");
  return name!;
}
async function directory(
  file: FileHandle,
  size: number,
  limits: ZipLimits,
): Promise<ZipEntry[]> {
  if (size < 22) fail("[archive]", "Invalid ZIP archive.");
  const tail = await read(
    file,
    Math.max(0, size - 65557),
    Math.min(size, 65557),
  );
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (
      tail.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + tail.readUInt16LE(i + 20) === tail.length
    ) {
      end = i;
      break;
    }
  if (end < 0) fail("[archive]", "ZIP directory is missing or truncated.");
  const eocd = tail.subarray(end),
    n = eocd.readUInt16LE(10),
    bytes = eocd.readUInt32LE(12),
    offset = eocd.readUInt32LE(16),
    absoluteEnd = size - tail.length + end;
  if (
    eocd.readUInt16LE(4) ||
    eocd.readUInt16LE(6) ||
    eocd.readUInt16LE(8) !== n
  )
    fail("[archive]", "Multi-disk ZIP is not supported.");
  if (n === 65535 || bytes === 0xffffffff || offset === 0xffffffff)
    fail("[archive]", "ZIP64 is not supported.");
  if (n > limits.maxEntries || bytes > 8388608)
    fail("[archive]", "ZIP directory exceeds the entry or size limit.");
  if (offset + bytes !== absoluteEnd)
    fail("[archive]", "ZIP directory bounds are inconsistent.");
  const central = await read(file, offset, bytes),
    entries: ZipEntry[] = [],
    seen = new Set<string>();
  let cursor = 0,
    declaredTotal = 0;
  const ranges: { start: number; end: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (
      cursor + 46 > central.length ||
      central.readUInt32LE(cursor) !== 0x02014b50
    )
      fail("[archive]", "Invalid ZIP central record.");
    const h = central.subarray(cursor),
      flags = h.readUInt16LE(8),
      method = h.readUInt16LE(10),
      crc = h.readUInt32LE(16),
      compressedSize = h.readUInt32LE(20),
      expanded = h.readUInt32LE(24),
      nameLen = h.readUInt16LE(28),
      extraLen = h.readUInt16LE(30),
      commentLen = h.readUInt16LE(32),
      disk = h.readUInt16LE(34),
      attrs = h.readUInt32LE(38),
      local = h.readUInt32LE(42);
    if (cursor + 46 + nameLen + extraLen + commentLen > central.length)
      fail("[archive]", "Truncated ZIP entry metadata.");
    const nameBytes = central.subarray(cursor + 46, cursor + 46 + nameLen),
      name = safeName(nameBytes, flags),
      directory = name.endsWith("/"),
      ignored =
        name.split("/").includes("__MACOSX") ||
        name.split("/").at(-1) === ".DS_Store";
    if (seen.has(name)) fail(name, "Duplicate ZIP entry path.");
    seen.add(name);
    if (flags & 1 || flags & 64)
      fail(name, "Encrypted ZIP entries are not supported.");
    if (flags & ~0x80e) fail(name, "Unsupported ZIP entry flags.");
    if (disk) fail(name, "Multi-disk ZIP is not supported.");
    if ([compressedSize, expanded, local].includes(0xffffffff))
      fail(name, "ZIP64 is not supported.");
    if (![0, 8].includes(method))
      fail(name, "Unsupported ZIP compression method.");
    if (((attrs >>> 16) & 0xf000) === 0xa000)
      fail(name, "Symbolic links are not allowed in ZIP files.");
    if (
      expanded > limits.maxEntryBytes ||
      compressedSize > limits.maxCompressedBytes
    )
      fail(name, "ZIP entry exceeds the size limit.");
    declaredTotal += expanded;
    if (declaredTotal > limits.maxExpandedBytes)
      fail(name, "Expanded ZIP exceeds the total size limit.");
    if (local + 30 > offset) fail(name, "ZIP local record is out of bounds.");
    const lh = await read(file, local, 30),
      ln = lh.readUInt16LE(26),
      le = lh.readUInt16LE(28);
    if (
      lh.readUInt32LE(0) !== 0x04034b50 ||
      lh.readUInt16LE(6) !== flags ||
      lh.readUInt16LE(8) !== method
    )
      fail(name, "ZIP local and central metadata do not match.");
    if (!nameBytes.equals(await read(file, local + 30, ln)))
      fail(name, "ZIP local and central file names do not match.");
    const start = local + 30 + ln + le;
    let finish = start + compressedSize;
    if (finish > offset) fail(name, "ZIP entry data is out of bounds.");
    if (!(flags & 8)) {
      if (
        lh.readUInt32LE(14) !== crc ||
        lh.readUInt32LE(18) !== compressedSize ||
        lh.readUInt32LE(22) !== expanded
      )
        fail(name, "ZIP local and central sizes or CRC do not match.");
    } else {
      const sig = await read(file, finish, 4),
        skip = sig.readUInt32LE(0) === 0x08074b50 ? 4 : 0;
      if (finish + skip + 12 > offset)
        fail(name, "ZIP descriptor is out of bounds.");
      const ds = await read(file, finish + skip, 12);
      if (
        ds.readUInt32LE(0) !== crc ||
        ds.readUInt32LE(4) !== compressedSize ||
        ds.readUInt32LE(8) !== expanded
      )
        fail(name, "ZIP descriptor does not match the central record.");
      finish += skip + 12;
    }
    ranges.push({ start: local, end: finish });
    entries.push({
      name,
      compressedSize,
      size: expanded,
      crc,
      method,
      flags,
      offset: start,
      directory,
      ignored,
    });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  if (cursor !== central.length)
    fail("[archive]", "Unexpected ZIP directory records.");
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++)
    if (ranges[i].start < ranges[i - 1].end)
      fail("[archive]", "Overlapping ZIP entries are not allowed.");
  return entries;
}
export async function readZip(
  source: AsyncIterable<Uint8Array>,
  limits: ZipLimits,
  onEntry: (entry: ZipEntryBytes) => Promise<void>,
  options: {
    validateEntries?: (entries: ZipEntry[]) => void;
    checkpoint?: () => Promise<void>;
  } = {},
) {
  const dir = await mkdtemp(join(tmpdir(), "chikari-zip-"));
  let file: FileHandle | undefined;
  try {
    file = await open(join(dir, "archive"), "wx+");
    let size = 0;
    for await (const chunk of source) {
      await options.checkpoint?.();
      size += chunk.length;
      if (size > limits.maxCompressedBytes)
        fail("[archive]", "Compressed ZIP exceeds the size limit.");
      await file.writeFile(chunk);
    }
    const entries = await directory(file, size, limits);
    options.validateEntries?.(entries);
    let total = 0;
    for (const entry of entries) {
      await options.checkpoint?.();
      let bytes = 0,
        crc = 0xffffffff;
      const chunks: Buffer[] = [];
      const append = (chunk: Uint8Array) => {
        bytes += chunk.length;
        total += chunk.length;
        if (bytes > limits.maxEntryBytes || total > limits.maxExpandedBytes)
          fail(
            entry.name,
            "Expanded ZIP exceeds the entry or total size limit.",
          );
        crc = updateCrc(crc, chunk);
        if (!entry.ignored && !entry.directory) chunks.push(Buffer.from(chunk));
      };
      const inflater = entry.method === 8 ? new Inflate(append) : null;
      try {
        for (
          let position = 0;
          position < entry.compressedSize;
          position += 1024
        ) {
          await options.checkpoint?.();
          const chunk = await read(
            file,
            entry.offset + position,
            Math.min(1024, entry.compressedSize - position),
          );
          if (inflater)
            inflater.push(
              chunk,
              position + chunk.length === entry.compressedSize,
            );
          else append(chunk);
        }
        if (inflater && entry.compressedSize === 0)
          inflater.push(new Uint8Array(), true);
      } catch (error) {
        if (error instanceof ZipValidationError) throw error;
        fail(entry.name, "Invalid compressed ZIP entry data.");
      }
      if (bytes !== entry.size || (crc ^ 0xffffffff) >>> 0 !== entry.crc)
        fail(entry.name, "ZIP entry size or CRC verification failed.");
      if (!entry.directory)
        await onEntry({
          name: entry.name,
          bytes: Buffer.concat(chunks),
          ignored: entry.ignored,
        });
    }
    return { entries: entries.length, expandedBytes: total };
  } finally {
    await file?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
