export type DraftContent = { kind: "text"; body: string };

export type DraftInput = {
  title: string;
  content: DraftContent;
  sourceMode: "text";
  policyVersion: number;
};

export type ChapterSummary = {
  id: string;
  workId: string;
  number: number;
  version: number;
  title: string;
  state: "draft" | "published" | "scheduled";
  updatedAt: string;
  publishedAt: string | null;
  scheduledAt: string | null;
  publicationIssue?: {
    state: "blocked" | "retry";
    message: string;
    nextAttemptAt: string;
  } | null;
};

export type ChapterDraft = {
  id: string;
  workId: string;
  number: number;
  version: number;
  workVersion: number;
  title: string;
  state: "draft" | "published" | "scheduled";
  updatedAt: string;
  publishedAt: string | null;
  scheduledAt: string | null;
  draftRevisionId: string;
  publishedRevisionId: string | null;
  scheduledRevisionId: string | null;
  draft: DraftInput;
  publicationIssue: {
    state: "blocked" | "retry";
    message: string;
    nextAttemptAt: string;
  } | null;
  warnings: string[];
};

export type NewChapterInput = {
  title: string;
  content: DraftContent;
  sourceMode: "text";
  policyVersion: number;
  number?: number;
  expectedWorkVersion: number;
  publication?:
    | { kind: "now"; acceptedGuidelines: true }
    | { kind: "later"; acceptedGuidelines: true; publishAt: string };
};

export type SaveChapterInput = {
  title: string;
  content: DraftContent;
  sourceMode: "text";
  policyVersion: number;
  expectedVersion: number;
};

export type PublicationInput = {
  expectedVersion: number;
  draft?: DraftInput;
  acceptedGuidelines: true;
};

export type ScheduleInput = {
  expectedVersion: number;
  draft?: DraftInput;
  acceptedGuidelines: true;
  publishAt: string;
};

export type PublishedChapterSnapshot = {
  id: string;
  workId: string;
  number: number;
  title: string;
  publishedAt: string;
  medium: "novel";
  revision: number;
  body: string | null;
};

export type OwnedPublishedChapterSummary = {
  id: string;
  number: number;
  title: string;
  publishedAt: string;
};
