import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createMediaFixture, readyAsset } from "./media-fixture";
export async function createCatalogFixture(
  options: Parameters<typeof createMediaFixture>[0] = {},
) {
  const f = await createMediaFixture(options);
  try {
    const cover = await readyAsset(f);
    const genre = await f.h.db.taxonomy.upsert({
      where: { kind_slug: { kind: "genre", slug: "fantasy" } },
      create: { kind: "genre", slug: "fantasy", name: "Fantasy" },
      update: {},
    });
    const warning = await f.h.db.taxonomy.upsert({
      where: { kind_slug: { kind: "warning", slug: "gore" } },
      create: {
        kind: "warning",
        slug: "gore",
        name: "Graphic violence and gore",
        minimumContentRating: "mature",
      },
      update: {},
    });
    const input = {
      title: "The Last Lantern",
      synopsis:
        "A traveler crosses the forgotten valley to find a lost lantern.",
      medium: "novel",
      coverId: cover.id,
      genreIds: [genre.id],
      warningIds: [],
      declaredContentRating: "safe",
    };
    const create = (body: unknown = input, key = randomUUID()) =>
      f.h.request({
        method: "POST",
        path: "/api/v1/works",
        token: f.session.accessToken,
        headers: { "Idempotency-Key": key },
        body,
      });
    return { ...f, credentials: f.input, cover, genre, warning, input, create };
  } catch (e) {
    await f.h.close();
    throw e;
  }
}
