import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { S3ArchiveStorage } from "../../src/core/storage/s3-archive-storage";
import { S3MediaStorage } from "../../src/core/storage/s3-media-storage";
import type { AppConfig } from "../../src/config/env";
for (const kind of ["archive", "image"] as const)
  test(`${kind} download closes oversized response before reading content`, async () => {
    const body = Readable.from([Buffer.from("never needed")]),
      client = {
        send: async () => ({ Body: body, ContentLength: 1000 }),
      } as any,
      config = { mediaBucket: "test-bucket" } as AppConfig;
    if (kind === "archive") {
      const store = new S3ArchiveStorage(config, client);
      await assert.rejects(async () => {
        for await (const chunk of store.openVersionStream(
          "archives/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000001/source.zip",
          "v1",
          100,
        )) {
        }
      });
    } else {
      const store = new S3MediaStorage(config, client);
      await assert.rejects(store.readVersion("staging/x/upload", "v1", 100));
    }
    assert.equal(body.destroyed, true);
  });
