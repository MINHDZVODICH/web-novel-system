import { readZip, ZipValidationError } from "./zip-reader";
import { numberedEntries, type NumberedEntry } from "./archive-names";
function error(path: string, reason: string): never {
  throw new ZipValidationError([{ path, reason }]);
}
function utf8(bytes: Uint8Array, path: string) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return error(path, "Use a valid UTF-8 text document.");
  }
}
function unescapeXml(text: string, path: string) {
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(text))
    error(path, "Invalid XML entity.");
  return text.replace(/&([^;]+);/g, (_, name: string) => {
    const basic: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
    };
    if (name in basic) return basic[name];
    const n = name.startsWith("#x")
      ? parseInt(name.slice(2), 16)
      : parseInt(name.slice(1), 10);
    if (!(
      [9, 10, 13].includes(n) ||
      (n >= 32 && n <= 0xd7ff) ||
      (n >= 0xe000 && n <= 0xfffd) ||
      (n >= 0x10000 && n <= 0x10ffff)
    ))
      error(path, "Invalid XML character reference.");
    return String.fromCodePoint(n);
  });
}
function documentText(xml: string, path: string) {
  if (
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(xml)
  )
    error(
      path,
      "DTD, external entities and invalid XML characters are not supported.",
    );
  const tokens =
      /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<[^>]*>|[^<]+/gy,
    stack: string[] = [],
    parts: string[] = [];
  let consumed = 0,
    roots = 0,
    m: RegExpExecArray | null;
  while ((m = tokens.exec(xml))) {
    if (m.index !== consumed) error(path, "Malformed DOCX XML.");
    consumed = tokens.lastIndex;
    const token = m[0];
    if (token.startsWith("<!--") || token.startsWith("<?")) continue;
    if (token.startsWith("<![CDATA[")) {
      if (stack.at(-1)?.split(":").at(-1) === "t")
        parts.push(token.slice(9, -3));
      continue;
    }
    if (token.startsWith("<")) {
      const tag = /^<(\/?)([A-Za-z_][\w.:-]*)([\s\S]*?)(\/?)>$/.exec(token);
      if (!tag) error(path, "Malformed DOCX XML tag.");
      const closing = tag[1] === "/",
        name = tag[2],
        local = name.split(":").at(-1),
        attrs = tag[3],
        self = tag[4] === "/";
      if (closing) {
        if (attrs.trim() || self || stack.pop() !== name)
          error(path, "Unbalanced DOCX XML tags.");
        if (local === "p") parts.push("\n");
      } else {
        let rest = attrs;
        const seen = new Set<string>();
        while (rest.trim()) {
          const a =
            /^\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(
              rest,
            );
          if (!a || seen.has(a[1]))
            error(path, "Malformed DOCX XML attributes.");
          seen.add(a[1]);
          unescapeXml(a[2] ?? a[3], path);
          rest = rest.slice(a[0].length);
        }
        if (!stack.length) {
          roots++;
          if (roots !== 1 || local !== "document")
            error(path, "The DOCX XML document root is invalid.");
        }
        if (local === "br" || local === "cr") parts.push("\n");
        if (local === "tab") parts.push("\t");
        if (!self) stack.push(name);
      }
    } else if (stack.at(-1)?.split(":").at(-1) === "t")
      parts.push(unescapeXml(token, path));
    else if (!stack.length && token.trim())
      error(path, "Text outside DOCX document root.");
  }
  if (consumed !== xml.length || stack.length || roots !== 1)
    error(path, "Truncated or malformed DOCX XML.");
  return parts.join("").trim();
}
async function docx(
  bytes: Uint8Array,
  path: string,
  checkpoint?: () => Promise<void>,
) {
  let xml: string | undefined;
  async function* source() {
    yield bytes;
  }
  const result = await readZip(
    source(),
    {
      maxCompressedBytes: 2000000,
      maxExpandedBytes: 2000000,
      maxEntryBytes: 2000000,
      maxEntries: 4096,
    },
    async (e) => {
      if (e.name === "word/document.xml") {
        if (e.bytes.length > 1000000)
          error(path, "DOCX document.xml exceeds the size limit.");
        xml = utf8(e.bytes, path);
      }
    },
    { checkpoint },
  );
  if (xml === undefined) error(path, "DOCX word/document.xml is missing.");
  return { body: documentText(xml, path), expandedBytes: result.expandedBytes };
}
export async function readNovelArchive(
  source: AsyncIterable<Uint8Array>,
  {
    checkpoint,
    requireConsecutiveNumbers = true,
  }: { checkpoint?: () => Promise<void>; requireConsecutiveNumbers?: boolean } = {},
) {
  let names: NumberedEntry[] = [],
    nestedBytes = 0;
  const chapters: { number: number; title: string; body: string }[] = [];
  const result = await readZip(
    source,
    {
      maxCompressedBytes: 10000000,
      maxExpandedBytes: 10000000,
      maxEntryBytes: 2000000,
      maxEntries: 4096,
    },
    async (e) => {
      if (e.ignored) return;
      const item = names.find((n) => n.name === e.name)!;
      let body: string;
      if (/\.docx$/i.test(e.name)) {
        const document = await docx(e.bytes, e.name, checkpoint);
        body = document.body;
        nestedBytes += document.expandedBytes;
      } else body = utf8(e.bytes, e.name);
      body = body.replace(/\r\n/g, "\n");
      if (/\u0000/.test(body))
        error(
          e.name,
          "Text contains a null character. Use a valid text document.",
        );
      if (!body.trim() || body.length > 50000)
        error(
          e.name,
          "Chapter content must contain between 1 and 50000 characters.",
        );
      if (nestedBytes > 10000000)
        error(e.name, "Nested DOCX expansion exceeds the total size limit.");
      chapters.push({ number: item.number, title: item.title!, body });
    },
    {
      validateEntries: (entries) => {
        names = numberedEntries(entries, "novel", 200, requireConsecutiveNumbers);
      },
      checkpoint,
    },
  );
  if (result.expandedBytes + nestedBytes > 10000000)
    error(
      "[archive]",
      "ZIP and nested DOCX expansion exceed the total size limit.",
    );
  chapters.sort((a, b) => a.number - b.number);
  return { kind: "chapters" as const, chapters };
}
