import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createCatalogFixture } from "./catalog-fixture";
export async function createChapterFixture(
  medium: "novel" | "comic" = "novel",
  options: Parameters<typeof createCatalogFixture>[0] = {},
) {
  const f = await createCatalogFixture(options);
  try {
    const r = await f.create({
      ...f.input,
      medium,
      ...(medium === "comic" ? { type: "manga" } : {}),
    });
    assert.equal(r.status, 201);
    const workId = r.body.data.id;
    const input = {
      title: "Chapter one",
      content:
        medium === "novel"
          ? { kind: "text", body: "" }
          : { kind: "pages", pages: [] },
      sourceMode: medium === "novel" ? "text" : "images",
      policyVersion: 1,
      expectedWorkVersion: r.body.data.version,
    };
    const command = (
      method: string,
      path: string,
      body?: unknown,
      key = randomUUID(),
    ) =>
      f.h.request({
        method,
        path: "/api/v1" + path,
        body,
        token: f.session.accessToken,
        headers: { "Idempotency-Key": key },
      });
    const createChapter = (body: unknown = input, key = randomUUID()) =>
      command("POST", `/works/${workId}/chapters`, body, key);
    return { ...f, workId, chapterInput: input, command, createChapter };
  } catch (e) {
    await f.h.close();
    throw e;
  }
}
