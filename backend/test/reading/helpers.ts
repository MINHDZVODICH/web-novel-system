import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
export async function readingFixture(medium: "novel" | "comic" = "novel") {
  const f = await createPublishedFixture(medium);
  const start = (
    options: { guest?: boolean; cookie?: string; chapterId?: string } = {},
  ) =>
    f.h.request({
      method: "POST",
      path: `/api/v1/reading/works/${f.workId}/chapters/${options.chapterId || f.chapter.id}/tickets`,
      token: options.guest ? undefined : f.session.accessToken,
      cookie: options.cookie,
      body: { contentMode: "safe" },
    });
  const event = (
    ticket: string,
    options: {
      kind?: string;
      eventId?: string;
      endVisible?: boolean;
      guest?: boolean;
      cookie?: string;
      token?: string;
    } = {},
  ) =>
    f.h.request({
      method: "POST",
      path: "/api/v1/reading/events",
      token: options.guest ? undefined : options.token || f.session.accessToken,
      cookie: options.cookie,
      body: {
        ticket,
        eventId: options.eventId || randomUUID(),
        kind: options.kind || "view",
        ...(options.endVisible !== undefined
          ? { endVisible: options.endVisible }
          : {}),
      },
    });
  const metrics = async () => {
    const [m] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    return m || { view_count: 0n };
  };
  return { ...f, start, event, metrics };
}
