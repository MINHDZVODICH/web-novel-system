import { unzipSync } from "fflate";
import type { Chapter } from "@/components/author/author-store";

const decoder = new TextDecoder("utf-8", { fatal: true });
const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function docxText(bytes: Uint8Array): string {
  const parts = unzipSync(bytes, { filter: entry => {
    if (entry.name !== "word/document.xml") return false;
    if (entry.originalSize > 1_000_000) throw Error("A DOCX document is too large.");
    return true;
  } });
  if (!parts["word/document.xml"]) throw Error("A DOCX file has no document content.");
  const xml = new DOMParser().parseFromString(decoder.decode(parts["word/document.xml"]), "application/xml");
  if (xml.querySelector("parsererror")) throw Error("A DOCX document is invalid.");
  return Array.from(xml.getElementsByTagNameNS(wordNamespace, "p"), p => {
    let text = "";
    const walk = (node: Element) => {
      if (node.namespaceURI === wordNamespace && node.localName === "t") text += node.textContent || "";
      else if (node.namespaceURI === wordNamespace && node.localName === "tab") text += "\t";
      else if (node.namespaceURI === wordNamespace && (node.localName === "br" || node.localName === "cr")) text += "\n";
      else for (const child of Array.from(node.children)) walk(child);
    };
    walk(p);
    return text;
  }).join("\n");
}

export async function readChapterArchive(file: File): Promise<Chapter[]> {
  if (!file.name.toLowerCase().endsWith(".zip") || file.size > 10_000_000) throw Error("Choose a ZIP file up to 10 MB.");
  let count = 0, total = 0;
  const names = new Set<string>();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
    if (entry.name.endsWith("/")) return false;
    if (entry.name.startsWith("__MACOSX/")) return false;
    if (entry.name.includes("\\") || entry.name.split("/").some(part => part === "..")) throw Error("Invalid file name in ZIP.");
    const name = entry.name.split("/").at(-1)!;
    if (!/^[1-9]\d{0,2}-.+\.(docx|txt|md|markdown)$/i.test(name)) throw Error(`Invalid file name: ${name}. Use 1-chapter title.docx, .txt or .md.`);
    if (names.has(name.toLowerCase())) throw Error(`Duplicate file name: ${name}.`);
    names.add(name.toLowerCase());
    count++; total += entry.originalSize;
    if (count > 200 || entry.originalSize > 2_000_000 || total > 10_000_000) throw Error("The ZIP contains too many files or too much data.");
    return true;
  } });
  if (!count) throw Error("The ZIP contains no chapter files.");
  return Object.entries(files).map(([path, bytes]) => {
    const name = path.split("/").at(-1)!;
    const match = name.match(/^([1-9]\d{0,2})-(.+)\.(docx|txt|md|markdown)$/i)!;
    const number = Number(match[1]), title = match[2].trim();
    if (number > 200 || title.length < 3 || title.length > 100) throw Error(`Invalid chapter number or title in ${name}.`);
    const body = (match[3].toLowerCase() === "docx" ? docxText(bytes) : decoder.decode(bytes)).replace(/\r\n?/g, "\n").trim();
    if (!body || body.length > 50000) throw Error(`Chapter ${number} must contain 1–50,000 characters.`);
    return { id: crypto.randomUUID(), number, title, body, state: "draft" as const, scheduledAt: "", notified: false, updated: new Date().toISOString() };
  }).sort((a, b) => a.number - b.number);
}
