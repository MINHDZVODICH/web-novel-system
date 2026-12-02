import type { PolicyBlock } from "@/lib/policy";

const embeddedTags = { h1: "h2", h2: "h3", h3: "h4", p: "p", li: "p" } as const;

export function PolicyContent({ blocks, embedded = false }: { blocks: PolicyBlock[]; embedded?: boolean }) {
  return <>{blocks.map((block, index) => {
    const Tag = embedded ? embeddedTags[block.tag] : block.tag === "li" ? "p" : block.tag;
    return <Tag className={block.tag === "li" ? "policy-list-item" : undefined} key={index}>{block.text}</Tag>;
  })}</>;
}
