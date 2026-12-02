import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { readComicArchive } from "../../src/features/chapters/imports/comic-archive-reader";
import { readNovelArchive } from "../../src/features/chapters/imports/novel-document-reader";
const policy = {
  version: 1,
  maxPages: 150,
  maxImageBytes: 5242880,
  maxChapterBytes: 209715200,
  maxPixels: 40000000,
  mimeTypes: ["image/png", "image/jpeg", "image/webp"],
};
async function* bytes(b: Uint8Array) {
  yield b;
}
test("comic pages are ordered numerically and preparation stays sequential", async () => {
  const files: any = {};
  for (const n of [10, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    files[`root/${n}.png`] = strToU8("image");
  files["__MACOSX/._1.png"] = strToU8("metadata");
  let active = 0,
    peak = 0;
  const result = await readComicArchive(
    bytes(zipSync(files)),
    policy,
    async (i) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return { assetId: String(i.index), sizeBytes: 5 };
    },
  );
  assert.deepEqual(
    result.pages.map((p) => p.assetId),
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  );
  assert.equal(peak, 1);
});
for (const files of [
  { "1.png": "a", "001.jpg": "b" },
  { "1.png": "a", "3.png": "b" },
  { "root/nested/1.png": "a" },
  { "1.zip": "a" },
  { "1.png": "a", "notes.txt": "b" },
])
  test(`comic rejects malformed numbered archive ${Object.keys(files).join(",")}`, async () => {
    const input = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([n, s]) => [n, strToU8(s)]),
      ),
    );
    await assert.rejects(
      readComicArchive(bytes(input), policy, async () => ({
        assetId: "x",
        sizeBytes: 1,
      })),
    );
  });
test("Novel DOCX and UTF8 preserve text while rejecting entities and malformed XML", async () => {
  const docx = (xml: string) => zipSync({ "word/document.xml": strToU8(xml) });
  const good = docx(
    '<?xml version="1.0"?><w:document xmlns:w="test"><w:body><w:p><w:r><w:t>A &amp; B</w:t></w:r></w:p></w:body></w:document>',
  );
  const result = await readNovelArchive(
    bytes(
      zipSync({
        "201-First.docx": good,
        "202-Second.txt": strToU8("Second draft"),
      }),
    ),
  );
  assert.equal(result.chapters[0].body, "A & B");
  assert.equal(result.chapters[1].number, 202);
  for (const xml of [
    '<!DOCTYPE root [<!ENTITY x SYSTEM "https://evil.test">]><w:document>&x;</w:document>',
    "<w:document><w:t>broken</w:document>",
  ])
    await assert.rejects(
      readNovelArchive(bytes(zipSync({ "1-First.docx": docx(xml) }))),
    );
});
