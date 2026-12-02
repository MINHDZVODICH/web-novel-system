import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import type { Clock } from "../../src/shared/contracts/clock";
import { createHttpHarness } from "./http-harness";
import { FakeCredentialProvider } from "./fake-credential-provider";
export class MutableClock implements Clock {
  constructor(private ms = Date.now()) {}
  now() {
    return new Date(this.ms);
  }
  advance(ms: number) {
    this.ms += ms;
  }
}
export async function createSessionFixture(
  options: Parameters<typeof createHttpHarness>[0] = {},
) {
  const provider = new FakeCredentialProvider(),
    clock = new MutableClock();
  const h = await createHttpHarness({
    ...options,
    credentialProvider: provider,
    clock,
  });
  try {
    const n = randomUUID().slice(0, 8);
    const input = {
      username: "reader" + n,
      email: n + "@example.test",
      password: "SecurePass123",
    };
    const registered = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: input,
    });
    assert.equal(registered.status, 201);
    const logged = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: input.username, password: input.password },
    });
    assert.equal(logged.status, 200);
    return {
      h,
      provider,
      clock,
      input,
      session: logged.body.data,
      cookie: logged.setCookie[0]?.split(";")[0],
      setCookie: logged.setCookie,
    };
  } catch (e) {
    await h.close();
    throw e;
  }
}
