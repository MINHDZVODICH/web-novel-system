import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import { Inject, Injectable } from "@nestjs/common";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import {
  PUBLISHED_READING_ACCESS,
  type PublishedReadingAccess,
} from "../../shared/contracts/published-reading";
import {
  PUBLIC_METRICS_WRITE,
  type PublicMetricsWrite,
} from "../../shared/contracts/public-metrics";
import {
  IDENTITY_READER,
  type IdentityReader,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type { ReadingActor } from "./reading.dto";
import { tokenHash } from "./reading-identity.service";
import { ReadingRatePolicy } from "./reading-rate-policy";
import {
  ReadingEventRepository,
  type ReadingEventRow,
  dayKey,
} from "./reading-event.repository";
export type ReadingEventInput = {
  ticket: string;
  eventId: string;
  kind: "view" | "complete";
  endVisible?: boolean;
};
export type ReadingEventResult = {
  outcome: "counted" | "duplicate" | "too_early" | "quarantined";
  eventId: string | null;
  retryAfterMs?: number;
};
@Injectable()
export class ReadingEventService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(PUBLISHED_READING_ACCESS)
    private readonly chapters: PublishedReadingAccess,
    @Inject(PUBLIC_METRICS_WRITE) private readonly metrics: PublicMetricsWrite,
    @Inject(ReadingEventRepository)
    private readonly repo: ReadingEventRepository,
    @Inject(ReadingRatePolicy) private readonly rate: ReadingRatePolicy,
    @Inject(IDENTITY_READER) private readonly identity: IdentityReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  async credit(tx: DbTx, event: ReadingEventRow) {
    const accounts = [
      ...new Set(
        [event.owner_id, event.user_id].filter((id): id is string => !!id),
      ),
    ].sort();
    for (const account of accounts)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"achievement:" + account + ":" + dayKey(event.day)},0))`;
    if (event.kind === "view")
      await this.metrics.recordEligibleView(tx, event.work_id, event.event_at);
    await this.repo.achievement(tx, event);
  }
  async record(
    actor: ReadingActor,
    input: ReadingEventInput,
  ): Promise<ReadingEventResult> {
    if (
      input.kind === "complete" &&
      (actor.kind !== "member" || input.endVisible !== true)
    )
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        "A member must reach the end of the chapter.",
      );
    const hash = tokenHash(
      JSON.stringify([
        input.ticket,
        input.eventId,
        input.kind,
        input.endVisible ?? null,
      ]),
    );
    const result = await this.db.transaction(async (tx) => {
      const prior = await this.repo.receipt(tx, actor.key, input.eventId);
      const [ticket] = await tx.$queryRaw<
        any[]
      >`SELECT * FROM reading_tickets WHERE token_hash=${tokenHash(input.ticket)}`;
      if (!ticket && !prior)
        throw new ApiFailure(404, "TICKET_404", "Reading ticket not found.");
      if (ticket && ticket.actor_key !== actor.key)
        throw new ApiFailure(
          409,
          "ACTOR_CHANGED",
          "The reading account has changed. Reopen the chapter.",
        );
      const workId = ticket?.work_id || prior.work_id,
        chapterId = ticket?.chapter_id || prior.outcome.chapterId;
      const owner = await tx.work.findUnique({
        where: { id: workId },
        select: { ownerId: true },
      });
      await lockReaderUsers(tx, [
        owner?.ownerId,
        actor.kind === "member" ? actor.userId : null,
      ]);
      if (!(await this.chapters.lockPublished(tx, workId, chapterId)))
        throw new ApiFailure(404, "CHAPTER_404", "Chapter not found.");
      if (actor.kind === "member")
        await this.identity.assertSession(tx, actor.principal);
      await this.repo.actorLock(tx, actor.key);
      const receipt = await this.repo.receipt(tx, actor.key, input.eventId);
      if (receipt) {
        if (receipt.payload_hash !== hash)
          throw new ApiFailure(
            409,
            "EVENT_409",
            "This reading event cannot be reused.",
          );
        const old = receipt.outcome.result as ReadingEventResult;
        return {
          ...old,
          outcome:
            old.outcome === "quarantined"
              ? ("quarantined" as const)
              : ("duplicate" as const),
        };
      }
      const now = this.clock.now();
      if (ticket.expires_at <= now)
        throw new ApiFailure(
          410,
          "TICKET_EXPIRED",
          "Reading ticket expired. Reopen the chapter.",
        );
      const [current] = await tx.$queryRaw<
        any[]
      >`SELECT * FROM reading_tickets WHERE id=${ticket.id}::uuid FOR UPDATE`;
      if (await this.rate.check(tx, actor, "event", now))
        return { limited: this.rate.limited(now) };
      const age = now.getTime() - current.issued_at.getTime();
      if (age < this.rate.policy.minAgeMs)
        return {
          outcome: "too_early" as const,
          eventId: null,
          retryAfterMs: this.rate.policy.minAgeMs - age,
        };
      const today = dayKey(now),
        viewDay = current.used_day ? dayKey(current.used_day) : today;
      let view = await this.repo.find(
          tx,
          actor.key,
          current.chapter_id,
          viewDay,
          "view",
        ),
        createdView = false;
      const held = await this.rate.held(tx, actor, now);
      if (!view) {
        view = await this.repo.insert(
          tx,
          actor,
          current,
          "view",
          viewDay,
          now,
          held ? "quarantined" : "eligible",
          null,
        );
        createdView = true;
        if (view.state === "eligible") await this.credit(tx, view);
      }
      await tx.$executeRaw`UPDATE reading_tickets SET used_day=${viewDay}::date,view_event_id=${view.id}::uuid WHERE id=${current.id}::uuid`;
      let event = view,
        created = createdView;
      if (input.kind === "complete") {
        const existing = await this.repo.find(
          tx,
          actor.key,
          current.chapter_id,
          today,
          "complete",
        );
        if (existing) {
          event = existing;
          created = false;
        } else {
          event = await this.repo.insert(
            tx,
            actor,
            current,
            "complete",
            today,
            now,
            held || view.state !== "eligible" ? "quarantined" : "eligible",
            view.id,
          );
          created = true;
          if (event.state === "eligible") await this.credit(tx, event);
        }
      }
      const response: ReadingEventResult = {
        outcome:
          event.state !== "eligible"
            ? "quarantined"
            : created
              ? "counted"
              : "duplicate",
        eventId: event.id,
      };
      await this.repo.saveReceipt(
        tx,
        actor.key,
        input.eventId,
        workId,
        hash,
        { chapterId, result: response },
        now,
      );
      return response;
    });
    if ("limited" in result) throw result.limited;
    return result;
  }
}
