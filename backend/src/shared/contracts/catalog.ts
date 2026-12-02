import type { components } from "./generated";
export type ContentRating = components["schemas"]["ContentRating"];
export type CreateNovelInput = components["schemas"]["WorkCreate"];
export type OwnedWork = components["schemas"]["OwnedWork"];
export type PublicWork = components["schemas"]["Work"];
export type { PolicyDocument } from "./policy-document";
export type CreateNovelResult = {
  work: OwnedWork;
  warnings: "DUPLICATE_TITLE"[];
};
