import policyData from "@/data/public/reference/info-pages.json";
import { readAccount } from "@/lib/local-account";

export type PolicyKind = "rules" | "privacy";
export type PolicyBlock = { tag: "h1" | "h2" | "h3" | "p" | "li"; text: string };
export const defaultPolicies = policyData as Record<PolicyKind, PolicyBlock[]>;
export const policyLabels: Record<PolicyKind, string> = { rules: "Community rules", privacy: "Privacy policy" };

function validatePolicy(value: unknown): asserts value is PolicyBlock[] {
  if (!Array.isArray(value) || !value.length || value.length > 200 || value[0]?.tag !== "h1" || !value.every(block =>
    block && typeof block === "object" && ["h1", "h2", "h3", "p", "li"].includes(block.tag) &&
    typeof block.text === "string" && block.text.trim().length > 0 && block.text.length <= 10000
  ) || value.reduce((length, block) => length + block.text.length, 0) > 100000) {
    throw Error("Each policy block needs text, up to 10,000 characters. Keep the document under 100,000 characters.");
  }
}

export function readPolicy(kind: PolicyKind): PolicyBlock[] {
  const raw = localStorage.getItem("chikari-policy:" + kind);
  if (raw === null) return defaultPolicies[kind];
  const blocks: unknown = JSON.parse(raw);
  validatePolicy(blocks);
  return blocks;
}

export function blocksToText(blocks: PolicyBlock[]): string {
  const parts: string[] = [];
  let currentList: string[] = [];

  for (const block of blocks) {
    if (block.tag === "li") {
      currentList.push(`• ${block.text}`);
    } else {
      if (currentList.length > 0) {
        parts.push(currentList.join("\n"));
        currentList = [];
      }
      if (block.tag === "h1") parts.push(`# ${block.text}`);
      else if (block.tag === "h2") parts.push(`## ${block.text}`);
      else if (block.tag === "h3") parts.push(`### ${block.text}`);
      else parts.push(block.text);
    }
  }
  if (currentList.length > 0) {
    parts.push(currentList.join("\n"));
  }
  return parts.join("\n\n");
}

export function textToBlocks(text: string, kind: PolicyKind = "rules"): PolicyBlock[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [{ tag: "h1", text: policyLabels[kind] }];
  }

  const rawParagraphs = trimmed.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const blocks: PolicyBlock[] = [];

  for (let i = 0; i < rawParagraphs.length; i++) {
    const p = rawParagraphs[i];
    if (i === 0) {
      blocks.push({ tag: "h1", text: p.replace(/^#\s*/, "").trim() });
    } else if (p.startsWith("### ")) {
      blocks.push({ tag: "h3", text: p.replace(/^###\s+/, "").trim() });
    } else if (p.startsWith("## ")) {
      blocks.push({ tag: "h2", text: p.replace(/^##\s+/, "").trim() });
    } else if (p.startsWith("# ")) {
      blocks.push({ tag: "h1", text: p.replace(/^#\s+/, "").trim() });
    } else {
      const lines = p.split("\n").map(l => l.trim()).filter(Boolean);
      if (lines.length > 0 && lines.every(l => /^[-*•]\s+|\d+\.\s+/.test(l))) {
        for (const line of lines) {
          blocks.push({ tag: "li", text: line.replace(/^[-*•]\s+|\d+\.\s+/, "").trim() });
        }
      } else {
        blocks.push({ tag: "p", text: p });
      }
    }
  }

  return blocks;
}

// shortcut: policies are saved on this browser only; use authenticated server storage when adding publishing.
export function savePolicy(kind: PolicyKind, blocks: PolicyBlock[]) {
  if (readAccount()?.role !== "admin") throw Error("Sign in as an administrator to save policies.");
  validatePolicy(blocks);
  localStorage.setItem("chikari-policy:" + kind, JSON.stringify(blocks));
  window.dispatchEvent(new Event("chikari-policy"));
}
