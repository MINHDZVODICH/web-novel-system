import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";

test("bounded diagnostic: baseline register and 503 error handling with PG state", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });

  try {
    // 1. Baseline register request
    const id1 = randomUUID().slice(0, 8);
    const user1 = `diag_${id1}`;
    const email1 = `${user1}@example.test`;

    const resSuccess = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: user1,
        email: email1,
        password: "DiagnosticPassword123!",
      },
    });

    const successReqId =
      resSuccess.headers["x-request-id"] ||
      resSuccess.body?.meta?.requestId ||
      "none";
    console.log("DIAGNOSTIC_BASELINE: STATUS=" + resSuccess.status);
    console.log("DIAGNOSTIC_BASELINE: REQUEST_ID=" + successReqId);
    console.log("DIAGNOSTIC_BASELINE: ERROR_CODE=" + (resSuccess.body?.error?.code || null));

    const userRow1 = await h.db.user.findFirst({
      where: { usernameKey: user1.toLowerCase() },
      select: {
        id: true,
        identityState: true,
        credentialState: true,
        status: true,
      },
    });
    if (userRow1) {
      console.log("DIAGNOSTIC_BASELINE: USER_IDENTITY_STATE=" + userRow1.identityState);
      console.log("DIAGNOSTIC_BASELINE: USER_CREDENTIAL_STATE=" + userRow1.credentialState);
      console.log("DIAGNOSTIC_BASELINE: USER_STATUS=" + userRow1.status);

      const ops1 = await h.db.credentialOperation.findMany({
        where: { userId: userRow1.id },
        select: { phase: true, state: true },
      });
      console.log("DIAGNOSTIC_BASELINE: CREDENTIAL_OPS=" + JSON.stringify(ops1));
    }

    assert.equal(resSuccess.status, 201);

    // 2. RegistrationService 503 branch diagnostic
    provider.failAfterCreate = true;
    const id2 = randomUUID().slice(0, 8);
    const user2 = `d503${id2}`;
    const email2 = `${user2}@example.test`;

    const res503 = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: user2,
        email: email2,
        password: "DiagnosticPassword123!",
      },
    });

    const reqId503 =
      res503.headers["x-request-id"] ||
      res503.body?.meta?.requestId ||
      "none";
    console.log("DIAGNOSTIC_503: STATUS=" + res503.status);
    console.log("DIAGNOSTIC_503: REQUEST_ID=" + reqId503);
    console.log("DIAGNOSTIC_503: ERROR_CODE=" + (res503.body?.error?.code || null));

    const userRow2 = await h.db.user.findFirst({
      where: { usernameKey: user2.toLowerCase() },
      select: {
        id: true,
        identityState: true,
        credentialState: true,
        status: true,
      },
    });
    if (userRow2) {
      console.log("DIAGNOSTIC_503: USER_IDENTITY_STATE=" + userRow2.identityState);
      console.log("DIAGNOSTIC_503: USER_CREDENTIAL_STATE=" + userRow2.credentialState);
      console.log("DIAGNOSTIC_503: USER_STATUS=" + userRow2.status);

      const ops2 = await h.db.credentialOperation.findMany({
        where: { userId: userRow2.id },
        select: { phase: true, state: true },
      });
      console.log("DIAGNOSTIC_503: CREDENTIAL_OPS=" + JSON.stringify(ops2));
    }

    assert.equal(res503.status, 503);
    assert.equal(res503.body?.error?.code, "IDENTITY_503");
  } finally {
    await h.close();
  }
});
