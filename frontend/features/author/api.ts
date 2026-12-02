import { apiRequest } from "@/shared/api/client";
import type {
  CreateNovelInput,
  CreateNovelResult,
  OwnedWork,
  PolicyDocument,
  Taxonomy,
  UpdateWorkDetailsInput,
  WorkStatistics,
} from "./models";

export async function getAuthorTerms(
  signal?: AbortSignal,
): Promise<PolicyDocument> {
  const res = await apiRequest<PolicyDocument>("/policies/author-terms", {
    signal,
  });
  return res.data;
}

export async function enableAuthorAccess(
  termsVersion: number,
  signal?: AbortSignal,
): Promise<void> {
  await apiRequest("/me/author-access", {
    method: "POST",
    body: { accepted: true, termsVersion },
    signal,
  });
}

export async function getTaxonomies(
  signal?: AbortSignal,
): Promise<Taxonomy[]> {
  const items: Taxonomy[] = [];
  let page = 1;
  while (true) {
    const res = await apiRequest<Taxonomy[]>("/taxonomies", {
      query: { page, limit: 100 },
      signal,
    });
    items.push(...res.data);
    if (!res.meta.hasNext || !res.data.length) break;
    page += 1;
  }
  return items;
}

export async function getOwnedWorks(
  query: {
    page?: number;
    limit?: number;
    q?: string;
    status?: string[];
    visibility?: string;
    selectedIds?: string[];
  } = {},
  signal?: AbortSignal,
): Promise<{ items: OwnedWork[]; total: number; hasNext: boolean }> {
  const res = await apiRequest<OwnedWork[]>("/me/works", {
    query: {
      page: query.page ?? 1,
      limit: query.limit ?? 50,
      q: query.q,
      status: query.status,
      visibility: query.visibility,
    },
    signal,
  });
  return {
    items: res.data,
    total: Number(res.meta.total ?? res.data.length),
    hasNext: Boolean(res.meta.hasNext),
  };
}

export async function getOwnedNovel(
  id: string,
  signal?: AbortSignal,
): Promise<OwnedWork> {
  const res = await apiRequest<OwnedWork>(`/works/${id}/manuscript`, { signal });
  return res.data;
}

export async function createNovel(
  input: CreateNovelInput,
  key: string,
  signal?: AbortSignal,
): Promise<CreateNovelResult> {
  const res = await apiRequest<OwnedWork>("/works", {
    method: "POST",
    body: input,
    headers: { "Idempotency-Key": key },
    signal,
  });
  return {
    work: res.data,
    warnings: (res.meta.warnings || []) as "DUPLICATE_TITLE"[],
  };
}

export async function updateWorkDetails(
  id: string,
  input: UpdateWorkDetailsInput,
  signal?: AbortSignal,
): Promise<OwnedWork> {
  const res = await apiRequest<OwnedWork>(`/works/${id}`, {
    method: "PATCH",
    body: input,
    signal,
  });
  return res.data;
}

export async function updateWorkStatus(
  id: string,
  status: "releasing" | "hiatus" | "completed",
  expectedVersion: number,
  signal?: AbortSignal,
): Promise<OwnedWork> {
  const res = await apiRequest<OwnedWork>(`/works/${id}/publication-status`, {
    method: "PATCH",
    body: { status, expectedVersion },
    signal,
  });
  return res.data;
}

export async function updateWorkVisibility(
  id: string,
  visibility: "public" | "hidden" | "private",
  expectedVersion: number,
  signal?: AbortSignal,
): Promise<OwnedWork> {
  const res = await apiRequest<OwnedWork>(`/works/${id}/visibility`, {
    method: "PATCH",
    body: { visibility, expectedVersion },
    signal,
  });
  return res.data;
}

export async function deleteWork(
  id: string,
  confirmationTitle: string,
  expectedVersion: number,
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiRequest<void>(`/works/${id}`, {
    method: "DELETE",
    body: { confirmationTitle, expectedVersion },
    headers: { "Idempotency-Key": key },
    signal,
  });
}

export async function deleteSelectedWorks(
  items: { workId: string; confirmationTitle: string; expectedVersion: number }[],
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiRequest<void>("/works/deletions", {
    method: "POST",
    body: { items },
    headers: { "Idempotency-Key": key },
    signal,
  });
}

export async function getWorkStatistics(
  id: string,
  signal?: AbortSignal,
): Promise<WorkStatistics> {
  const res = await apiRequest<WorkStatistics>(`/works/${id}/statistics`, {
    signal,
  });
  return res.data;
}

export async function getStatusWarningPreferences(
  signal?: AbortSignal,
): Promise<Record<string, boolean>> {
  const res = await apiRequest<Record<string, boolean>>(
    "/me/preferences/publication-status-warnings",
    { signal },
  );
  return res.data;
}

export async function setStatusWarningPreference(
  status: string,
  dismissed: boolean,
  signal?: AbortSignal,
): Promise<void> {
  await apiRequest(`/me/preferences/publication-status-warnings/${status}`, {
    method: "PUT",
    body: { dismissed },
    signal,
  });
}
