import { z } from "zod";

export const WORK_LANGUAGES = [
  "Vietnamese",
  "English",
  "Chinese (Simplified)",
  "Japanese",
  "Korean",
] as const;

export type WorkLanguage = (typeof WORK_LANGUAGES)[number];

export const workLanguageSchema = z.enum(WORK_LANGUAGES);

const languageByKey = new Map<string, WorkLanguage>([
  ["vietnamese", "Vietnamese"],
  ["english", "English"],
  ["chinese (simplified)", "Chinese (Simplified)"],
  ["chinese-simplified", "Chinese (Simplified)"],
  ["japanese", "Japanese"],
  ["korean", "Korean"],
]);

export function normalizeWorkLanguage(raw: string): WorkLanguage | null {
  return languageByKey.get(raw.trim().toLowerCase()) ?? null;
}
