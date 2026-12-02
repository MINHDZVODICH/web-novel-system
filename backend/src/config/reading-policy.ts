export const READING_DEFAULTS = {
  minAgeMs: 3000,
  ticketTtlSeconds: 7200,
  ticketsPerMinute: 30,
  eventsPerMinute: 120,
  ipPerMinute: 1000,
  distinctPerMinute: 20,
  holdSeconds: 900,
};
export type ReadingPolicy = typeof READING_DEFAULTS;
export function loadReadingPolicy(env: NodeJS.ProcessEnv): ReadingPolicy {
  const vars: Record<keyof ReadingPolicy, string> = {
    minAgeMs: "ACTIVITY_TICKET_MIN_AGE_MS",
    ticketTtlSeconds: "ACTIVITY_TICKET_TTL_SECONDS",
    ticketsPerMinute: "ACTIVITY_TICKETS_PER_ACTOR_MINUTE",
    eventsPerMinute: "ACTIVITY_EVENTS_PER_ACTOR_MINUTE",
    ipPerMinute: "ACTIVITY_REQUESTS_PER_IP_MINUTE",
    distinctPerMinute: "ACTIVITY_DISTINCT_CHAPTERS_REVIEW_MINUTE",
    holdSeconds: "ACTIVITY_REVIEW_HOLD_SECONDS",
  };
  const result = { ...READING_DEFAULTS };
  for (const key of Object.keys(vars) as (keyof ReadingPolicy)[]) {
    if (env[vars[key]] !== undefined) {
      const n = Number(env[vars[key]]);
      if (!Number.isSafeInteger(n) || n < 1 || n > 1000000)
        throw new Error("Invalid " + vars[key]);
      result[key] = n;
    }
  }
  if (result.ticketTtlSeconds * 1000 <= result.minAgeMs)
    throw new Error("Ticket TTL must exceed minimum view age");
  return result;
}
