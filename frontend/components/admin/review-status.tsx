import { reviewStatuses, type ReviewStatus } from "@/lib/review-status";

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  return <span className={`admin-status${status === "new" ? " admin-status-new" : ""}`}>{reviewStatuses[status]}</span>;
}
