import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("chapter positions shift atomically while revision pointers cannot cross chapters", async () => {
  const f = await createCatalogFixture();
  try {
    const r = await f.create();
    assert.equal(r.status, 201);
    const workId = r.body.data.id;
    const a = randomUUID(),
      b = randomUUID(),
      ra = randomUUID(),
      rb = randomUUID();
    await f.h.db.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO chapters(id,work_id,number,version,draft_revision_id,updated_at) VALUES (${a}::uuid,${workId}::uuid,1,1,${ra}::uuid,now()),(${b}::uuid,${workId}::uuid,2,1,${rb}::uuid,now())`;
      await tx.$executeRaw`INSERT INTO chapter_revisions(id,chapter_id,sequence,title,title_key,content,source_mode,policy_version) VALUES (${ra}::uuid,${a}::uuid,1,'One','one','{"kind":"text","body":""}'::jsonb,'text',1),(${rb}::uuid,${b}::uuid,1,'Two','two','{"kind":"text","body":""}'::jsonb,'text',1)`;
    });
    await f.h.db.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE chapters SET number=number+1 WHERE work_id=${workId}::uuid`;
    });
    const rows = await f.h.db.$queryRaw<
      { number: bigint }[]
    >`SELECT number FROM chapters WHERE work_id=${workId}::uuid ORDER BY number`;
    assert.deepEqual(
      rows.map((x) => Number(x.number)),
      [2, 3],
    );
    await assert.rejects(
      f.h.db
        .$executeRaw`UPDATE chapters SET published_revision_id=${rb}::uuid WHERE id=${a}::uuid`,
    );
    await assert.rejects(
      f.h.db
        .$executeRaw`UPDATE chapters SET number=9007199254740992 WHERE id=${a}::uuid`,
    );
    await assert.rejects(
      f.h.db
        .$executeRaw`UPDATE chapter_revisions SET title='Changed' WHERE id=${ra}::uuid`,
    );
  } finally {
    await f.h.close();
  }
});
