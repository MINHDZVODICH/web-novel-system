import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import {
  readZip,
  crc32,
  ZipValidationError,
} from "../../src/features/chapters/imports/zip-reader";
const limits = {
  maxCompressedBytes: 10000000,
  maxExpandedBytes: 10000000,
  maxEntryBytes: 2000000,
  maxEntries: 4096,
};
async function* stream(bytes: Uint8Array) {
  for (let i = 0; i < bytes.length; i += 17) yield bytes.subarray(i, i + 17);
}
const textZip = () =>
  zipSync({
    "1-One.txt": strToU8("First chapter"),
    "2-Two.txt": strToU8("Second chapter"),
  });
test("streamed ZIP preserves original bytes and validates CRC32", async () => {
  assert.equal(crc32(strToU8("123456789")), 0xcbf43926);
  const bytes = textZip(),
    before = bytes.slice(),
    entries: any[] = [];
  await readZip(stream(bytes), limits, async (e) => {
    entries.push([e.name, Buffer.from(e.bytes).toString()]);
  });
  assert.deepEqual(entries, [
    ["1-One.txt", "First chapter"],
    ["2-Two.txt", "Second chapter"],
  ]);
  assert.deepEqual(bytes, before);
});
for (const name of ["../1.png", "/1.png", "a\\1.png", "a/../../1.png"])
  test(`reject unsafe path ${name}`, async () => {
    const bytes = zipSync({ [name]: strToU8("x") });
    await assert.rejects(
      readZip(stream(bytes), limits, async () => {}),
      ZipValidationError,
    );
  });
test("declared or actual entry and archive byte limits stop expansion", async () => {
  const bytes = zipSync({ "1.txt": strToU8("x".repeat(10000)) });
  await assert.rejects(
    readZip(stream(bytes), { ...limits, maxEntryBytes: 100 }, async () => {}),
    /limit|size/i,
  );
  await assert.rejects(
    readZip(
      stream(bytes),
      { ...limits, maxCompressedBytes: 10 },
      async () => {},
    ),
    /limit|size/i,
  );
});
test("central/local metadata mismatch, CRC damage, encryption and ZIP64 are rejected", async () => {
  const source = zipSync({ "1.txt": strToU8("abc") }, { level: 0 }),
    central = Buffer.from(source).indexOf(
      Buffer.from([0x50, 0x4b, 0x01, 0x02]),
    );
  for (const modify of [
    (b: Buffer) => b.writeUInt16LE(1, 6),
    (b: Buffer) => b.writeUInt32LE(0xffffffff, central + 20),
    (b: Buffer) => b.writeUInt32LE(10, 18),
    (b: Buffer) => {
      b[35] ^= 1;
    },
  ]) {
    const bytes = Buffer.from(source);
    modify(bytes);
    await assert.rejects(
      readZip(stream(bytes), limits, async () => {}),
      ZipValidationError,
    );
  }
});
test("symlink and multi-disk central records never extract", async () => {
  const source = zipSync({ "1.txt": strToU8("abc") }),
    b = Buffer.from(source),
    central = b.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  b.writeUInt32LE(0xa1ff0000, central + 38);
  await assert.rejects(
    readZip(stream(b), limits, async () => {}),
    ZipValidationError,
  );
  const c = Buffer.from(source),
    end = c.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  c.writeUInt16LE(1, end + 4);
  await assert.rejects(
    readZip(stream(c), limits, async () => {}),
    ZipValidationError,
  );
});
