import { createPublishedFixture } from "../helpers/work-actions-fixture";
export async function libraryFixture() {
  const f = await createPublishedFixture();
  const call = (
    kind: "read" | "bookmark" | "unbookmark" | "rate",
    body?: unknown,
    token = f.session.accessToken,
    id = f.workId,
  ) =>
    f.h.request({
      method:
        kind === "read" ? "GET" : kind === "unbookmark" ? "DELETE" : "PUT",
      path: `/api/v1/me/${kind === "read" ? "work-interactions" : kind === "rate" ? "ratings" : "bookmarks"}/${id}`,
      token,
      body,
    });
  return { ...f, call };
}
