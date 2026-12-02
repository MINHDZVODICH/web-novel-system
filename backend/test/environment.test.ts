import { test } from "node:test";
import assert from "node:assert/strict";
import { checkUc31Environment } from "../scripts/check-uc31-environment";
test("live readiness rejects a non-test database before any probe", async () => {
  let probes = 0;
  const r = await checkUc31Environment({
    env: {
      DATABASE_URL: "postgresql://user:secret@localhost/production",
      TEST_DATABASE_URL: "postgresql://user:secret@localhost/production",
    },
    probe: async () => {
      probes++;
    },
  });
  assert.equal(
    r.checks.find((c) => c.name === "isolated test database")?.ok,
    false,
  );
  assert.equal(probes, 0);
  assert.ok(!JSON.stringify(r).includes("secret"));
});
test("missing media and approved policy are explicit blockers without leaking secrets", async () => {
  const r = await checkUc31Environment({
    env: {
      DATABASE_URL: "postgresql://user:secret@localhost/novelverse_test",
      JWT_SIGNING_KEY: "private-value-that-must-never-be-printed",
    },
    probe: async () => {},
  });
  for (const name of [
    "media configuration",
    "approved author terms",
  ])
    assert.equal(r.checks.find((c) => c.name === name)?.ok, false);
  assert.ok(!JSON.stringify(r).includes("private-value"));
});
