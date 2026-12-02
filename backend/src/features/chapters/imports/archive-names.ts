import { ZipValidationError, type ZipEntry } from "./zip-reader";
export type NumberedEntry = {
  name: string;
  number: number;
  fileName: string;
  title?: string;
};
export function numberedEntries(
  entries: ZipEntry[],
  kind: "comic" | "novel",
  maximum: number,
  requireConsecutiveNumbers = true,
) {
  const errors: { path: string; reason: string }[] = [],
    result: NumberedEntry[] = [],
    roots = new Set<string>(),
    numbers = new Set<number>(),
    titles = new Set<string>();
  for (const e of entries) {
    if (e.ignored || e.directory) continue;
    const parts = e.name.split("/");
    if (parts.length > 2 || parts.some((p) => !p)) {
      errors.push({
        path: e.name,
        reason: "Keep files at the ZIP root or inside one root folder.",
      });
      continue;
    }
    roots.add(parts.length === 2 ? parts[0] : "");
    const fileName = parts.at(-1)!,
      match =
        kind === "comic"
          ? /^(\d+)\.(png|jpe?g|webp)$/i.exec(fileName)
          : /^(\d+)\s*-\s*(.+)\.(txt|md|markdown|docx)$/i.exec(fileName);
    if (!match) {
      errors.push({
        path: e.name,
        reason:
          kind === "comic"
            ? "Name each image 1.png, 2.png, and so on. Only JPEG, PNG and WebP are allowed."
            : "Name each chapter <number>-<title>.txt, .md, .markdown or .docx.",
      });
      continue;
    }
    const n = Number(match[1]),
      title = kind === "novel" ? match[2].trim() : undefined;
    if (!Number.isSafeInteger(n) || n < 1) {
      errors.push({
        path: e.name,
        reason: "The chapter or page number must be a positive safe integer.",
      });
      continue;
    }
    if (numbers.has(n))
      errors.push({
        path: e.name,
        reason: `Duplicate ${kind === "comic" ? "page" : "chapter"} number ${n}.`,
      });
    numbers.add(n);
    if (title !== undefined) {
      if (title.length < 3 || title.length > 100)
        errors.push({
          path: e.name,
          reason: "Chapter titles must contain between 3 and 100 characters.",
        });
      if (titles.has(title.toLowerCase()))
        errors.push({
          path: e.name,
          reason: "Duplicate chapter title in this ZIP.",
        });
      titles.add(title.toLowerCase());
    }
    result.push({
      name: e.name,
      fileName,
      number: n,
      ...(title !== undefined ? { title } : {}),
    });
  }
  if (roots.size > 1)
    errors.push({
      path: "[archive]",
      reason:
        "Use one common root folder for all files, or put all files at the ZIP root.",
    });
  if (result.length < 1 || result.length > maximum)
    errors.push({
      path: "[archive]",
      reason: `Choose between 1 and ${maximum} ${kind === "comic" ? "pages" : "chapter files"} per ZIP.`,
    });
  result.sort((a, b) => a.number - b.number);
  if (requireConsecutiveNumbers) {
    const first = kind === "comic" ? 1 : result[0]?.number;
    result.forEach((e, i) => {
      if (e.number !== first + i)
        errors.push({
          path: e.name,
          reason: `Numbers must be consecutive; expected ${first + i}.`,
        });
    });
  }
  if (errors.length) throw new ZipValidationError(errors);
  return result;
}
