import { bookKey, library, type Book } from "./public-data";
const statuses = ["Planning", "Reading", "Rereading", "Paused", "Completed", "Dropped"];
export type ImportBookmark = { key: string; status: string; rating: number | null; chapter: number | null };
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else if (quoted || !field) quoted = !quoted; else throw Error("Malformed CSV quotes."); } else if (!quoted && (c === "," || c === "\n")) { row.push(field); field = ""; if (c === "\n") { rows.push(row); row = []; } } else if (c !== "\r" || quoted) field += c; }
  if (quoted) throw Error("Unclosed CSV quote.");
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(s => s.trim()));
}
export function parseBookmarkImport(text: string, catalog: Book[] = library): { rows: ImportBookmark[]; unmatched: number } {
  if (text.length > 10_000_000) throw Error("The expanded file must be under 10 MB.");
  const source = text.replace(/^\uFEFF/, "").trim(); let records: Record<string, unknown>[];
  if (source.startsWith("<")) {
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("XML entities and document types are not supported.");
    const doc = new DOMParser().parseFromString(source, "application/xml"); if (doc.querySelector("parsererror")) throw Error("Invalid XML file.");
    records = [...doc.querySelectorAll("manga,bookmark,entry")].map(node => Object.fromEntries([...node.children].map(n => [n.tagName, n.textContent || ""])));
  } else if (source.startsWith("{") || source.startsWith("[")) {
    const v = JSON.parse(source); const collection = Array.isArray(v) ? v : v.bookmarks || v.items || v.entries || v.data?.MediaListCollection?.lists?.flatMap((l: { entries?: unknown[] }) => l.entries || []);
    if (!Array.isArray(collection)) throw Error("Expected a bookmarks or entries array."); records = collection;
  } else { const [headers, ...rows] = parseCsv(source); if (!headers || headers.length < 2) throw Error("CSV headers are missing."); records = rows.map(row => Object.fromEntries(headers.map((h, i) => [h.trim().toLowerCase(), row[i] || ""]))); }
  if (!records.length || records.length > 5000) throw Error("Import between 1 and 5000 bookmarks at a time.");
  const byKey = new Map(catalog.map(b => [bookKey(b), b])); const byTitle = new Map(catalog.map(b => [b.title.toLowerCase(), b]));
  const rows = new Map<string, ImportBookmark>(); let unmatched = 0;
  for (const item of records) {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw Error("Invalid bookmark record.");
    const media = item.media as { title?: { english?: string; romaji?: string } } | undefined;
    const title = String(item.title || item.series_title || item.name || media?.title?.english || media?.title?.romaji || "");
    const book = byKey.get(String(item.key || item.slug || "")) || byTitle.get(title.toLowerCase());
    if (!book) { unmatched++; continue; }
    const rawStatus = String(item.status || item.my_status || "Planning"); const aliases: Record<string, string> = { "1": "Reading", "2": "Completed", "3": "Paused", "4": "Dropped", "6": "Planning", current: "Reading", planning: "Planning", completed: "Completed", paused: "Paused", dropped: "Dropped", repeating: "Rereading", "plan to read": "Planning", "on-hold": "Paused", stalled: "Paused", unread: "Planning", "want to read": "Planning" };
    const status = statuses.find(s => s.toLowerCase() === rawStatus.toLowerCase()) || aliases[rawStatus.toLowerCase()]; if (!status) throw Error(`Unknown reading status: ${rawStatus.slice(0, 40)}`);
    const value = item.rating ?? item.my_score ?? item.score; const rating = value == null || value === "" || Number(value) === 0 ? null : Number(value);
    if (rating !== null && (!Number.isFinite(rating) || rating < 1 || rating > 10)) throw Error("Ratings must be between 1 and 10.");
    const progress = item.chapter ?? item.my_read_chapters ?? item.progress; const chapter = progress == null || progress === "" ? null : Number(progress);
    if (chapter !== null && (!Number.isSafeInteger(chapter) || chapter < 0 || chapter > 100000)) throw Error("Invalid chapter progress.");
    rows.set(bookKey(book), { key: bookKey(book), status, rating, chapter });
  }
  if (!rows.size) throw Error("No titles in this file match the local catalog. Your library was not changed.");
  return { rows: [...rows.values()], unmatched };
}
export async function readImportFile(file: File) {
  if (file.size > 5_000_000) throw Error("Choose a file under 5 MB.");
  if (!/\.(json|csv|xml|gz)$/i.test(file.name)) throw Error("Choose a JSON, CSV, XML or gzip file.");
  if (!/\.gz$/i.test(file.name)) return file.text();
  const reader = file.stream().pipeThrough(new DecompressionStream("gzip")).getReader(); let size = 0; const chunks: Uint8Array[] = [];
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 10_000_000) throw Error("The expanded file must be under 10 MB."); chunks.push(value); } } finally { await reader.cancel(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; } return new TextDecoder().decode(bytes);
}
export function exportBookmarks(rows: (ImportBookmark & { title: string })[], format: string) {
  const xml = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]!));
  const csv = (v: unknown) => '"' + String(v ?? "").replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  return format === "csv" ? ["key,title,status,rating,chapter", ...rows.map(r => [r.key, r.title, r.status, r.rating, r.chapter].map(csv).join(","))].join("\r\n") : format === "xml" ? '<?xml version="1.0" encoding="UTF-8"?><bookmarks>' + rows.map(r => "<bookmark>" + Object.entries(r).map(([k, v]) => `<${k}>${xml(v)}</${k}>`).join("") + "</bookmark>").join("") + "</bookmarks>" : JSON.stringify({ version: 1, bookmarks: rows }, null, 2);
}
