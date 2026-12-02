import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MAIL_SENDER_PORT } from "../../src/core/mail/mail.tokens";
import { RateLimiterService } from "../../src/core/rate-limiter/rate-limiter.service";
import { PasswordResetService } from "../../src/features/auth/password-reset.service";

test("outbox lease fencing: stale worker cannot overwrite reassigned lease or dispatched state", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  const id = randomUUID().slice(0, 8);
  const username = "fence" + id;
  const email = `${id}@example.test`;

  let pauseWorker1DuringMail: (() => void) | null = null;
  let worker1Paused = false;
  let createdEventId: string | null = null;

  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: RateLimiterService,
        useValue: { checkLimit: () => ({ allowed: true }) },
      },
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            if (to === email) {
              sentLinks.push(link);
              if (worker1Paused) {
                worker1Paused = false;
                await new Promise<void>((resolve) => {
                  pauseWorker1DuringMail = resolve;
                });
              }
            }
          },
        },
      },
    ],
  });

  try {
    await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });

    // Enqueue reset email outbox event
    await h.request({
      method: "POST",
      path: "/api/v1/auth/password-resets",
      body: { email },
    });

    const [eventRow] = await h.db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM outbox_events
      WHERE type = 'auth.password_reset_email'
        AND dispatched_at IS NULL
        AND payload->>'toEmail' = ${email}
      LIMIT 1
    `;
    assert.ok(eventRow, "Outbox event must exist");
    createdEventId = eventRow.id;

    const outbox = h.resolve(PasswordResetService);

    // 1. Worker 1 claims event via standard production processOutboxBatch(10) (no test override argument)
    worker1Paused = true;
    const worker1Promise = outbox.processOutboxBatch(10);

    // Wait until Worker 1 has claimed the event and entered sendPasswordResetEmail
    for (let i = 0; i < 50; i++) {
      if (pauseWorker1DuringMail) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(pauseWorker1DuringMail, "Worker 1 reached mail sender and paused");

    const [claimedEv] = await h.db.$queryRaw<Array<{ locked_by: string | null }>>`
      SELECT locked_by FROM outbox_events WHERE id = ${eventRow.id}::uuid
    `;
    assert.ok(claimedEv?.locked_by, "Worker 1 claimed event with dynamic locked_by");

    // 2. Simulate lease expiration while Worker 1 is paused
    await h.db.$executeRaw`
      UPDATE outbox_events
      SET lease_until = now() - interval '10 seconds'
      WHERE id = ${eventRow.id}::uuid
    `;

    // 3. Worker 2 claims the expired lease with workerId 'active-worker-2'
    await h.db.$executeRaw`
      UPDATE outbox_events
      SET locked_by = 'active-worker-2', lease_until = now() + interval '120 seconds'
      WHERE id = ${eventRow.id}::uuid
    `;

    // Verify Worker 2 now owns the lease
    const [evBeforeResume] = await h.db.$queryRaw<Array<{ locked_by: string | null; dispatched_at: Date | null }>>`
      SELECT locked_by, dispatched_at FROM outbox_events WHERE id = ${eventRow.id}::uuid
    `;
    assert.equal(evBeforeResume.locked_by, "active-worker-2");
    assert.equal(evBeforeResume.dispatched_at, null);

    // 4. Stale Worker 1 resumes and tries to complete dispatch
    if (pauseWorker1DuringMail) (pauseWorker1DuringMail as () => void)();
    const stats1 = await worker1Promise;

    // DELIVERABLE 4 ASSERTION:
    // Stale Worker 1 MUST NOT have overwritten Worker 2's lease!
    // In database, locked_by must STILL be 'active-worker-2', NOT NULL!
    const [evAfterResume] = await h.db.$queryRaw<Array<{ locked_by: string | null; dispatched_at: Date | null }>>`
      SELECT locked_by, dispatched_at FROM outbox_events WHERE id = ${eventRow.id}::uuid
    `;
    assert.equal(
      evAfterResume.locked_by,
      "active-worker-2",
      "Stale Worker 1 must NOT overwrite reassigned lease locked_by",
    );
    assert.equal(
      evAfterResume.dispatched_at,
      null,
      "Stale Worker 1 must NOT mark reassigned event as dispatched",
    );
    assert.equal(
      stats1.sent,
      0,
      "Stale Worker 1 stats must NOT count lost lease as sent",
    );
  } finally {
    if (pauseWorker1DuringMail) (pauseWorker1DuringMail as () => void)();
    if (createdEventId) {
      await h.db.$executeRaw`DELETE FROM outbox_events WHERE id = ${createdEventId}::uuid`.catch(() => undefined);
    }
    await h.close();
  }
});

test("outbox lease fencing: failure handler does not overwrite reassigned lease or attempts", async () => {
  const provider = new FakeCredentialProvider();
  const id = randomUUID().slice(0, 8);
  const username = "fenceerr" + id;
  const email = `${id}@example.test`;

  let pauseWorkerDuringError: (() => void) | null = null;
  let workerPaused = false;
  let createdEventId: string | null = null;

  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: RateLimiterService,
        useValue: { checkLimit: () => ({ allowed: true }) },
      },
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string) => {
            if (to === email && workerPaused) {
              workerPaused = false;
              await new Promise<void>((resolve) => {
                pauseWorkerDuringError = resolve;
              });
              throw new Error("Simulated mail send transport failure");
            }
          },
        },
      },
    ],
  });

  try {
    await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });

    await h.request({
      method: "POST",
      path: "/api/v1/auth/password-resets",
      body: { email },
    });

    const [eventRow] = await h.db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM outbox_events
      WHERE type = 'auth.password_reset_email'
        AND dispatched_at IS NULL
        AND payload->>'toEmail' = ${email}
      LIMIT 1
    `;
    assert.ok(eventRow);
    createdEventId = eventRow.id;

    const outbox = h.resolve(PasswordResetService);
    workerPaused = true;
    const workerPromise = outbox.processOutboxBatch(10);

    for (let i = 0; i < 50; i++) {
      if (pauseWorkerDuringError) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(pauseWorkerDuringError, "Worker reached mail sender and paused");

    // Reassign lease to active-worker-2 before failure handler writes
    await h.db.$executeRaw`
      UPDATE outbox_events
      SET locked_by = 'active-worker-2', lease_until = now() + interval '120 seconds'
      WHERE id = ${eventRow.id}::uuid
    `;

    // Resume worker to execute catch block
    if (pauseWorkerDuringError) (pauseWorkerDuringError as () => void)();
    const stats = await workerPromise;

    // Stale worker's failure handler must not overwrite locked_by
    const [evAfter] = await h.db.$queryRaw<Array<{ locked_by: string | null; attempts: number }>>`
      SELECT locked_by, attempts FROM outbox_events WHERE id = ${eventRow.id}::uuid
    `;
    assert.equal(evAfter.locked_by, "active-worker-2", "Failure handler must not overwrite reassigned lease");
    assert.equal(evAfter.attempts, 0, "Stale worker failure must not increment attempts of reassigned lease");
    assert.equal(stats.failed, 0, "Stale worker must not report failure for lost lease");
  } finally {
    if (pauseWorkerDuringError) (pauseWorkerDuringError as () => void)();
    if (createdEventId) {
      await h.db.$executeRaw`DELETE FROM outbox_events WHERE id = ${createdEventId}::uuid`.catch(() => undefined);
    }
    await h.close();
  }
});
