import type { DbTx } from "../../core/database/database.service";
import type { Principal } from "./auth";
import type { components } from "./generated";
export type DraftInput = components["schemas"]["ChapterDraftInput"];
export type NewChapterInput = components["schemas"]["ChapterCreate"];
export type SaveChapterInput = components["schemas"]["ChapterPatch"];
export type PublicationInput = components["schemas"]["PublicationInput"];
export type ScheduleInput = components["schemas"]["ScheduleInput"];
export type ChapterDraft = components["schemas"]["ChapterDraft"];
export type ChapterMediaPolicy = {
  version: number;
  maxPages: number;
  maxImageBytes: number;
  maxChapterBytes: number;
  maxPixels: number;
  mimeTypes: string[];
};
export type PageSlotInput = components["schemas"]["ChapterPageSlotInput"];
export type WorkChapterContext = {
  id: string;
  ownerId: string;
  medium: string;
  status: string;
  visibility: string;
  locked: boolean;
  deletedAt: Date | null;
  version: number;
  chapterCount: number;
  publishedChapterCount: number;
};
export interface ChapterWorkAccess {
  findPublic(tx: DbTx, workId: string): Promise<WorkChapterContext | null>;
  findReadable(
    tx: DbTx,
    userId: string | null,
    workId: string,
  ): Promise<WorkChapterContext | null>;
  lockOwned(
    tx: DbTx,
    userId: string,
    workId: string,
  ): Promise<WorkChapterContext>;
  applyChange(
    tx: DbTx,
    workId: string,
    change: {
      chapterDelta: number;
      publishedDelta: number;
      publicationTime?: Date;
      updatedAt: Date;
    },
  ): Promise<void>;
}
export type VerifiedPage = {
  assetId: string;
  sourceVersionId: string;
  verifiedObjectKey: string;
  mime: string;
  sizeBytes: number;
  width: number;
  height: number;
};
export interface ChapterMediaAccess {
  attachDraft(
    tx: DbTx,
    input: {
      revisionId: string;
      workId: string;
      ownerId: string;
      slots: PageSlotInput[];
      requireReady: boolean;
      policyVersion: number;
    },
  ): Promise<void>;
  validateReady(
    tx: DbTx,
    input: {
      revisionId: string;
      workId: string;
      ownerId: string;
      policyVersion: number;
    },
  ): Promise<VerifiedPage[]>;
}
export interface ScheduledAuthorAccess {
  checkAndLock(
    tx: DbTx,
    userId: string,
  ): Promise<{ allowed: boolean; reason: string | null }>;
}
export const CHAPTER_WORK_ACCESS = Symbol("ChapterWorkAccess");
export const CHAPTER_MEDIA_ACCESS = Symbol("ChapterMediaAccess");
export const SCHEDULED_AUTHOR_ACCESS = Symbol("ScheduledAuthorAccess");

export interface ChapterMediaPolicyReader {
  current(tx?: DbTx): Promise<ChapterMediaPolicy>;
  byVersion(version: number, tx?: DbTx): Promise<ChapterMediaPolicy>;
}
export interface ImportedPagePreparation {
  prepareImportedPage(input: {
    ownerId: string;
    workId: string;
    importId: string;
    index: number;
    bytes: Uint8Array;
    policy: ChapterMediaPolicy;
  }): Promise<{ assetId: string; sizeBytes: number }>;
}
export const CHAPTER_MEDIA_POLICY_READER = Symbol("ChapterMediaPolicyReader");
export const IMPORTED_PAGE_PREPARATION = Symbol("ImportedPagePreparation");

export const CHAPTER_MEDIA_VISIBILITY = Symbol("ChapterMediaVisibility");
