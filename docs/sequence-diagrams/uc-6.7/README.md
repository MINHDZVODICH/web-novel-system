# UC6.7 Leaderboard — sequence diagrams

**Backend:** implemented in khiem; **UI:** demo retained, fetch integration pending. Route `/leaderboard`. Sources: [use case](../../use-case/6.7.xem-leaderboard.md), [approved design](../../superpowers/specs/2026-11-13-uc67-leaderboard-design.md), [OpenAPI](../../openapi.yaml).

Controller/Guard verifies Member, current account/session and strict query. Repositories/ports is a logical lane combining private Rankings persistence with exported Users/Reading/Catalog ports; it is not a new microservice. One transaction object is shared across ports where a coherent read is needed. Authorization never comes from browser storage.

Three GET endpoints `/api/v1/rankings/readers|authors|works`: UTC day/week/last_month, Monday start, previous calendar month; default last_month and40 rows. Ranked score strings are exact bigint values. Reads use accepted completion daily achievements; authors use attributed daily views; Featured uses work daily views, current public policy and safe/all. Community rankings is hidden. Valid activity admission is UC6.2; opening this page does not add views.

Snapshot is requester-bound, expires24h, uses opaque token/hash, and stores only ID/rank/score. q uses current name/username after assigning rank; top ignores q. Cleanup has24h grace and bounded500 batch. Existing-token requests check current session/expiry/context, not just token possession. Refresh creates a new snapshot; late accepted activity affects the new board only. There is no retroactive score-revocation API.

## 01 Open / Refresh

[Mermaid source](01-load-and-rank.mmd) · [SVG](01-load-and-rank.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User as Member
    participant UI as Leaderboard UI
    participant API as Controller / Guard
    participant Rank as Rankings service
    participant Data as Repositories / ports
    participant DB as PostgreSQL
    participant Media as Media URL port
    User->>UI: Open board / Refresh
    UI->>API: GET rankings/board, period, q, limit
    API->>Data: Authenticate JWT and current session
    Data->>DB: Read account and session generation
    alt Invalid session
        API-->>UI: 401, no board
    else Member and valid query
        API->>Rank: getBoard(principal, query)
        Rank->>Data: Create owner-bound snapshot
        Data->>DB: Requester lock, recheck session, quota, COMMIT
        alt More than 6 creates in UTC minute
            Data-->>API: 429 and Retry-After
            API-->>UI: Keep same-account board, show wait
        else Admitted
            Data->>DB: BEGIN REPEATABLE READ, recheck requester
            Data->>DB: Read daily metrics, current eligible names, coverage
            Note over Data,DB: Readers: completed chapters, Authors: attributed views, Featured: work daily views
            Data->>DB: Insert header and ranked ID/score rows, COMMIT
            Data-->>Rank: Opaque token, fixed period and asOf
            Rank->>Data: Read first page, global top and count in RR
            Data->>DB: Current eligibility and literal name filter
            Data-->>Rank: Candidate window and rank boundary
            Rank->>Media: Prepare covers for allowed candidates
            Media-->>Rank: Short-lived URL or expected null fallback
            Rank->>Data: Final RR: session, expiry, eligibility, names and count
            Data->>DB: Recheck same snapshot, preserve rank boundary
            Data-->>Rank: Allowed rows, current top and hasNext
            Note over Rank,Media: Prepare a changed top and recheck, at most two preparation rounds
            alt Cannot form stable allowed response
                Rank-->>API: 503, no partial success
                API-->>UI: Load error
            else Ready, empty or insufficient history
                Rank-->>API: topEntry, items, cursor, snapshot metadata
                API-->>UI: 200 no-store
                UI-->>User: Board or explicit empty / insufficient-data state
            end
        end
    end
    Note over UI,API: UI fetch integration is pending, current UI retains demo data
```

## 02 Search, pagination and navigation

[Mermaid source](02-filter-refresh-and-open.mmd) · [SVG](02-filter-refresh-and-open.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User as Member
    participant UI as Leaderboard UI
    participant API as Controller / Guard
    participant Rank as Rankings service
    participant Data as Repositories / ports
    participant DB as PostgreSQL
    participant Media as Media URL port
    User->>UI: Search by name / Load more
    UI->>API: GET same board, period, snapshot, q, cursor
    API->>Rank: Valid Member and strict query
    Rank->>Data: Open snapshot for current requester
    Data->>DB: Session + token hash + owner + expiry + context
    alt Unknown / foreign or expired snapshot
        Data-->>API: 404 or 410, no new snapshot
        API-->>UI: Ask explicit reopen / Refresh
    else Wrong board, period or mode
        Data-->>API: 409
        API-->>UI: Do not append incompatible results
    else Valid snapshot
        Rank->>Rank: Verify HMAC cursor binding to snapshot, q, limit
        Rank->>Data: Fixed ranks + live eligible names, filter before page limit
        Data->>DB: RR read top ignoring q, matches and count
        Data-->>Rank: Candidate page and last examined rank
        Rank->>Media: Prepare missing cover URLs
        Media-->>Rank: URLs / expected null
        Rank->>Data: Final RR recheck and current metadata
        Data->>DB: Rows within original rank boundary, remaining rows after it
        Data-->>Rank: Safe page, top, count and hasNext
        Rank-->>API: Preserve rank gaps, never consume unreturned lookahead
        API-->>UI: 200 with same token and original asOf
        UI-->>User: Append rows, or no-name-match with global top
    end
    opt Refresh
        User->>UI: Refresh same board, period and q
        UI->>UI: Clear selected row, omit snapshot and cursor
        UI->>API: GET new snapshot through create flow
        API-->>UI: New board or explicit error
        UI-->>User: Announce refreshed only on success
    end
    opt Open selected entry
        User->>UI: View profile / View author / View story
        UI-->>User: Navigate to supplied current public route
        Note over UI,API: Destination checks its own access, live profile backend is separate scope
    end
    Note over UI,DB: Snapshot TTL24h, cleanup after another24h, token never bypasses session
```

## Branches and boundaries

| Condition | Behavior |
| --- | --- |
| Missing/revoked/expired session |401, no main boards |
| Bad query/cursor |400, do not mix pages |
| Unknown/foreign token |404; expired retained token410; wrong board/period/mode409 |
| Incomplete Featured history |200 state insufficient_data and availableFrom, empty items/top; not a fabricated full board |
| Valid complete period without eligible rows |200 state empty |
| No q match but a global entry remains |items=[], state ready, topEntry unchanged by q |
| Hide/Delete/lock/mature change during signing |Final RR filters row and counts; no renumbering, cursor advances only the examined window, lookahead stays available |
| Top/cover changes |At most two preparation rounds, otherwise503 instead of stale metadata |
| Account renamed |Current name/href/search, original rank/score |
| Six snapshot creates used in minute |429/Retry-After; existing snapshot pages do not consume this quota |
| Service/network error |No fake empty board or success notification |

Prepare covers outside transactions, then recheck eligibility; expected MEDIA_404/MEDIA_503 can give null cover, unexpected DB errors remain503. No promise to retract downloaded files or changes committed after the final check. The public profile backend, demo/import and AWS operation are outside this delivery. Mermaid render/PNG inspection is separate from actual API/browser verification.
