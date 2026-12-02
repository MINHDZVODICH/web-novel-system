import { apiRequest } from "@/shared/api/client";
import type {
  ChapterDraft,
  ChapterSummary,
  NewChapterInput,
  OwnedPublishedChapterSummary,
  PublicationInput,
  PublishedChapterSnapshot,
  SaveChapterInput,
  ScheduleInput,
} from "./models";

export async function importChapterArchive(workId: string, version: number, file: File) {
  const body = new FormData();
  body.set("expectedWorkVersion", String(version));
  body.set("file", file);
  const response = await apiRequest<{ importedCount: number; workVersion: number }>(
    `/works/${workId}/chapter-imports/direct`,
    { method: "POST", body, headers: { "Idempotency-Key": crypto.randomUUID() } },
  );
  return response.data;
}

export async function listOwnedChapters(
  workId: string,
  query: {
    page?: number;
    limit?: number;
    q?: string;
    state?: "draft" | "published" | "scheduled";
    direction?: "asc" | "desc";
  } = {},
  signal?: AbortSignal,
): Promise<{ items: ChapterSummary[]; total: number; hasNext: boolean }> {
  const res = await apiRequest<ChapterSummary[]>(
    `/me/works/${workId}/chapters`,
    {
      query: {
        page: query.page ?? 1,
        limit: query.limit ?? 100,
        q: query.q,
        state: query.state,
        direction: query.direction ?? "asc",
      },
      signal,
    },
  );
  return {
    items: res.data,
    total: Number(res.meta.total ?? res.data.length),
    hasNext: Boolean(res.meta.hasNext),
  };
}

export async function listAllOwnedChapters(
  workId: string,
  signal?: AbortSignal,
): Promise<ChapterSummary[]> {
  const items: ChapterSummary[] = [];
  let page = 1;
  while (true) {
    const res = await listOwnedChapters(
      workId,
      { page, limit: 100, direction: "asc" },
      signal,
    );
    items.push(...res.items);
    if (!res.hasNext || !res.items.length) break;
    page += 1;
  }
  return items;
}

export async function listOwnedPublishedChapters(
  workId: string,
  signal?: AbortSignal,
): Promise<OwnedPublishedChapterSummary[]> {
  const items: OwnedPublishedChapterSummary[] = [];
  let page = 1;
  while (true) {
    const res = await apiRequest<OwnedPublishedChapterSummary[]>(
      `/me/works/${workId}/published-chapters`,
      { query: { page, limit: 100 }, signal },
    );
    items.push(...res.data);
    if (!res.meta.hasNext || !res.data.length) break;
    page += 1;
  }
  return items;
}

export async function getChapterDraft(
  workId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(
    `/works/${workId}/chapters/${chapterId}/draft`,
    { signal },
  );
  return res.data;
}

export async function getPublishedChapter(
  workId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<PublishedChapterSnapshot> {
  const res = await apiRequest<PublishedChapterSnapshot>(
    `/works/${workId}/chapters/${chapterId}`,
    { signal },
  );
  return res.data;
}

export async function createChapterDraft(
  workId: string,
  input: NewChapterInput,
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(`/works/${workId}/chapters`, {
    method: "POST",
    body: input,
    headers: { "Idempotency-Key": key },
    signal,
  });
  return res.data;
}

export async function saveChapterDraft(
  workId: string,
  chapterId: string,
  input: SaveChapterInput,
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(
    `/works/${workId}/chapters/${chapterId}/draft`,
    {
      method: "PATCH",
      body: input,
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}

export async function publishChapter(
  workId: string,
  chapterId: string,
  input: PublicationInput,
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(
    `/works/${workId}/chapters/${chapterId}/publications`,
    {
      method: "POST",
      body: input,
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}

export async function scheduleChapter(
  workId: string,
  chapterId: string,
  input: ScheduleInput,
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(
    `/works/${workId}/chapters/${chapterId}/schedule`,
    {
      method: "POST",
      body: input,
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}

export async function cancelChapterSchedule(
  workId: string,
  chapterId: string,
  expectedVersion: number,
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft> {
  const res = await apiRequest<ChapterDraft>(
    `/works/${workId}/chapters/${chapterId}/schedule`,
    {
      method: "DELETE",
      body: { expectedVersion },
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}

export async function bulkPublishChapters(
  workId: string,
  input: {
    expectedWorkVersion: number;
    items: { chapterId: string; expectedVersion: number }[];
    acceptedGuidelines: true;
  },
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft[]> {
  const res = await apiRequest<ChapterDraft[]>(
    `/works/${workId}/chapter-publications`,
    {
      method: "POST",
      body: { ...input, kind: "now" },
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}

export async function bulkScheduleChapters(
  workId: string,
  input: {
    kind: "later";
    expectedWorkVersion: number;
    items: { chapterId: string; expectedVersion: number }[];
    publishAt: string;
    acceptedGuidelines: true;
  },
  key: string,
  signal?: AbortSignal,
): Promise<ChapterDraft[]> {
  const res = await apiRequest<ChapterDraft[]>(
    `/works/${workId}/chapter-publications`,
    {
      method: "POST",
      body: input,
      headers: { "Idempotency-Key": key },
      signal,
    },
  );
  return res.data;
}
