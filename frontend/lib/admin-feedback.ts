import { reviewStatuses } from "@/lib/review-status";
import { apiRequest } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";

export const feedbackStatuses = reviewStatuses;
export type FeedbackStatus = keyof typeof feedbackStatuses;
export type FeedbackReview = {
  status: FeedbackStatus;
  note: string;
  expectedVersion: number;
};
export type FeedbackItem = {
  id: string;
  title: string;
  body: string;
  author: string;
  source: string;
  status: FeedbackStatus;
  note: string;
  version: number;
  createdAt: string;
};

type ApiFeedbackReview = components["schemas"]["FeedbackReview"];

function mapFeedback(d: ApiFeedbackReview): FeedbackItem {
  return {
    id: d.post.id,
    title: d.post.title || "",
    body: d.post.body || "",
    author: d.post.author?.username || "Anonymous",
    source: "Site feedback",
    status: d.status,
    note: d.note,
    version: d.version,
    createdAt: d.post.createdAt,
  };
}

export async function readAdminFeedback(): Promise<FeedbackItem[]> {
  const res = await apiRequest<ApiFeedbackReview[]>("/admin/feedback", {
    query: { limit: 100 },
  });
  return (res.data || []).map(mapFeedback);
}

export async function saveAdminFeedbackReview(
  id: string,
  review: FeedbackReview,
): Promise<{ status: FeedbackStatus; note: string; version: number }> {
  if (
    !Object.hasOwn(feedbackStatuses, review.status) ||
    typeof review.note !== "string" ||
    review.note.length > 4000
  ) {
    throw new Error("Choose a valid status and keep the note under 4,000 characters.");
  }
  if (!Number.isInteger(review.expectedVersion) || review.expectedVersion < 0) {
    throw new Error("A valid review version is required.");
  }
  const res = await apiRequest<ApiFeedbackReview>(`/admin/feedback/${id}`, {
    method: "PATCH",
    body: {
      status: review.status,
      note: review.note,
      expectedVersion: review.expectedVersion,
    },
  });
  return {
    status: res.data.status,
    note: res.data.note,
    version: res.data.version,
  };
}
