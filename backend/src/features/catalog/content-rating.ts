import type { ContentRating } from "../../shared/contracts/catalog";
export function deriveContentRating(
  declared: ContentRating,
  floors: ContentRating[],
  adminFloor: ContentRating | null,
): ContentRating {
  return [declared, ...floors, adminFloor].includes("mature")
    ? "mature"
    : "safe";
}
