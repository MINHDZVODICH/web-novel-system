// Captures public author metadata for every catalog title and the reference book.
// Source: https://chikari.moe/api/{novels,series}/<slug> -> authors[]
// Run with: node scripts/prepare-authors.mjs
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../data/public/reference/", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("catalog.json", root), "utf8"));
const reference = JSON.parse(await readFile(new URL("book-reference.json", root), "utf8"));
const api = "https://chikari.moe/api";
const concurrency = 6;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const targets = new Map();
for (const series of catalog.series) {
  const key = series.medium === "novel" ? "novel:" + series.slug : series.slug;
  targets.set(key, { key, slug: series.slug, medium: series.medium === "novel" ? "novels" : "series" });
}
targets.set("novel:" + reference.book.slug, { key: "novel:" + reference.book.slug, slug: reference.book.slug, medium: "novels" });

async function capture(target) {
  const url = `${api}/${target.medium}/${encodeURIComponent(target.slug)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      const authors = (Array.isArray(data.authors) ? data.authors : [])
        .filter((a) => a && typeof a.name === "string" && typeof a.slug === "string")
        .map((a) => ({ name: a.name, slug: a.slug, role: typeof a.role === "string" ? a.role : "author" }));
      return { key: target.key, authors };
    } catch (error) {
      if (attempt === 3) return { key: target.key, authors: [], error: String(error) };
      await delay(400 * attempt);
    }
  }
  return { key: target.key, authors: [] };
}

const list = [...targets.values()];
const results = [];
for (let index = 0; index < list.length; index += concurrency) {
  const batch = list.slice(index, index + concurrency);
  results.push(...(await Promise.all(batch.map(capture))));
  process.stdout.write(`\r${Math.min(index + concurrency, list.length)}/${list.length}`);
}
process.stdout.write("\n");

const books = {};
const authors = {};
let failed = 0;
for (const { key, authors: people, error } of results) {
  if (error) failed++;
  if (!people?.length) continue;
  const unique = [...new Map(people.map((a) => [a.slug, a])).values()];
  books[key] = unique;
  for (const person of unique) {
    authors[person.slug] ??= { name: person.name, books: [] };
    if (!authors[person.slug].books.includes(key)) authors[person.slug].books.push(key);
  }
}

const sorted = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(
  new URL("authors.json", root),
  JSON.stringify({
    note: "Public author metadata captured from chikari.moe for the titles in this snapshot. Regenerate with scripts/prepare-authors.mjs.",
    source: "https://chikari.moe",
    books: sorted(books),
    authors: sorted(authors),
  }),
);
console.log(`Wrote ${Object.keys(books).length} titles and ${Object.keys(authors).length} authors (${failed} fetch failures).`);
