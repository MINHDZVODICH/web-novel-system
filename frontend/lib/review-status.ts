export const reviewStatuses = { new: "New", in_progress: "In Progress", dismissed: "Dismissed", resolved: "Resolved" } as const;
export type ReviewStatus = keyof typeof reviewStatuses;
