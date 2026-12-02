"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Clock3, RefreshCw, Search, Star, Trophy, User, Users } from "lucide-react";
import { Avatar, Tabs } from "./common";
import { useLocalAccount } from "@/lib/local-account";
import { boards, periods, type BoardId, type BoardRow, type PeriodId } from "@/lib/leaderboard";
import { usePreferences } from "../preferences";
import {
  fetchRankings,
  normalizeMediaUrl,
  type RankingBoardEndpoint,
  type RankingEntryDto,
  type RankingPeriodParam,
} from "@/features/catalog/public-catalog-adapter";

const PAGE = 40;
const BOARD_ICONS: Record<string, React.ReactNode> = {
  "Top reads": <Clock3 size={16} aria-hidden="true" />,
  "Top authors": <Users size={16} aria-hidden="true" />,
  "Featured series": <Star size={16} aria-hidden="true" />,
};

function Face({ row }: { row: BoardRow }) {
  if (row.person) return <Avatar person={row.person} size={42} />;
  if (!row.image) return <Avatar person={null} size={42} />;
  return <Image className="leaderboard-cover" src={row.image} alt="" width={42} height={63} />;
}

function toApiBoard(board: BoardId): RankingBoardEndpoint {
  if (board === "reads") return "readers";
  if (board === "authors") return "authors";
  return "works";
}

function toApiPeriod(period: PeriodId): RankingPeriodParam {
  if (period === "today") return "day";
  if (period === "week") return "week";
  return "last_month";
}

function entryToBoardRow(entry: RankingEntryDto, board: BoardId): BoardRow {
  const scoreNum = Number(entry.score) || 0;
  const formattedScore = scoreNum.toLocaleString("en-US");
  if (entry.kind === "person") {
    const unit = board === "reads" ? "chapters read" : "views";
    return {
      id: `${entry.kind}:${entry.id}`,
      kind: "person",
      name: entry.name || entry.username,
      href: entry.href,
      score: scoreNum,
      scoreLabel: `${formattedScore} ${unit}`,
      detail: `@${entry.username}`,
    };
  }
  return {
    id: `${entry.kind}:${entry.id}`,
    kind: "series",
    name: entry.name,
    href: entry.href,
    score: scoreNum,
    scoreLabel: `${formattedScore} views`,
    detail: `${entry.medium}${entry.author ? ` · ${entry.author.name}` : ""}`,
    image: normalizeMediaUrl(entry.coverUrl),
  };
}

export function LeaderboardView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready } = useLocalAccount();
  const userId = user?.id;
  const { discovery } = usePreferences();

  const boardOf = (value: string | null): BoardId =>
    boards.some((b) => b.id === value) ? (value as BoardId) : "reads";
  const periodOf = (value: string | null): PeriodId =>
    periods.some((p) => p.id === value) ? (value as PeriodId) : "today";

  const board = boardOf(searchParams.get("board"));
  const period = periodOf(searchParams.get("period"));
  const query = searchParams.get("q") || "";
  const searchQuery = query.trim();

  const [selected, setSelected] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [topRow, setTopRow] = useState<BoardRow | null>(null);
  const [rankingState, setRankingState] = useState<"ready" | "empty" | "insufficient_data">("empty");
  const [availableFrom, setAvailableFrom] = useState<string | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<string | undefined>(undefined);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const snapshotCacheRef = useRef<
    Map<
      string,
      {
        snapshot: string;
        response: Awaited<ReturnType<typeof fetchRankings>>;
      }
    >
  >(new Map());
  const handledRefreshRef = useRef(0);

  const boardInfo = boards.find((b) => b.id === board) || boards[0];
  const periodInfo = periods.find((p) => p.id === period) || periods[0];
  const contentMode = discovery.ratings.some((r) => r !== "safe") ? "all" : "safe";

  useEffect(() => {
    if (!ready || !userId) return;
    const cacheKey = `${userId}:${board}:${period}:${contentMode}`;
    const forceRefresh = refresh !== handledRefreshRef.current;
    if (forceRefresh) {
      handledRefreshRef.current = refresh;
      snapshotCacheRef.current.delete(cacheKey);
    }

    const cached = snapshotCacheRef.current.get(cacheKey);
    if (cached && !searchQuery) {
      const mapped = cached.response.items.map((item) => entryToBoardRow(item, board));
      setRows(mapped);
      setTopRow(
        cached.response.topEntry
          ? entryToBoardRow(cached.response.topEntry, board)
          : mapped[0] || null,
      );
      setRankingState(cached.response.meta.state);
      setAvailableFrom(cached.response.meta.availableFrom);
      setSnapshot(cached.response.meta.snapshot);
      setNextCursor(cached.response.meta.nextCursor);
      setHasNext(cached.response.meta.hasNext);
      setError("");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");
    setSnapshot(cached?.snapshot);
    setNextCursor(null);
    setHasNext(false);

    const timer = window.setTimeout(() => {
      void fetchRankings(toApiBoard(board), {
        period: toApiPeriod(period),
        q: searchQuery || undefined,
        limit: PAGE,
        snapshot: cached?.snapshot,
        contentMode,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          if (!searchQuery && res.meta.snapshot) {
            snapshotCacheRef.current.set(cacheKey, {
              snapshot: res.meta.snapshot,
              response: res,
            });
          }
          const mapped = res.items.map((item) => entryToBoardRow(item, board));
          setRows(mapped);
          setTopRow(res.topEntry ? entryToBoardRow(res.topEntry, board) : mapped[0] || null);
          setRankingState(res.meta.state);
          setAvailableFrom(res.meta.availableFrom);
          setSnapshot(res.meta.snapshot);
          setNextCursor(res.meta.nextCursor);
          setHasNext(res.meta.hasNext);
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          setRows([]);
          setTopRow(null);
          setError(err?.message || "Rankings are currently unavailable.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [ready, userId, board, period, searchQuery, refresh, contentMode]);

  async function loadMore() {
    if (!snapshot || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const res = await fetchRankings(toApiBoard(board), {
        period: toApiPeriod(period),
        q: query.trim() || undefined,
        limit: PAGE,
        snapshot,
        cursor: nextCursor,
        contentMode,
      });
      const mapped = res.items.map((item) => entryToBoardRow(item, board));
      setRows((prev) => [...prev, ...mapped]);
      setNextCursor(res.meta.nextCursor);
      setHasNext(res.meta.hasNext);
    } catch (err: any) {
      setError(err?.message || "Failed to load additional rankings.");
    } finally {
      setLoadingMore(false);
    }
  }

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/leaderboard?${next.toString()}`);
  }

  const selectedRow = rows.find((row) => row.id === selected) || null;
  function changeBoard(label: string) {
    const next = boards.find((b) => b.label === label);
    if (next) {
      updateFilter("board", next.id);
      setSelected(null);
      setStatus("");
    }
  }
  function changePeriod(label: string) {
    const next = periods.find((p) => p.label === label);
    if (next) {
      updateFilter("period", next.id);
      setSelected(null);
      setStatus("");
    }
  }
  function open(kind: BoardRow["kind"], row: BoardRow | null) {
    if (!row || row.kind !== kind) {
      setStatus("Please select a story or author in the board.");
      return;
    }
    router.push(row.href);
  }

  const honorRow = topRow || rows[0] || null;

  return (
    <main id="main-content" className="leaderboard-page">
      <h1>Leaderboard</h1>
      <p>
        {ready && !user
          ? "Sign in to compare reads, authors and featured series."
          : boardInfo.description}
      </p>
      {ready && !user ? (
        <div className="leaderboard-gate">
          <Trophy size={30} aria-hidden="true" />
          <p role="status">Please log in to view the Leaderboard.</p>
          <div className="leaderboard-buttons">
            <Link className="button primary" href="/login?next=/leaderboard">
              Log in
            </Link>
            <Link className="button secondary" href="/signup">
              Sign up
            </Link>
          </div>
        </div>
      ) : (
        <>
          <Tabs
            label="Leaderboard board"
            value={boardInfo.label}
            options={boards.map((b) => b.label)}
            icons={BOARD_ICONS}
            onChange={changeBoard}
          />
          <Tabs
            label="Leaderboard period"
            value={periodInfo.label}
            options={periods.map((p) => p.label)}
            onChange={changePeriod}
          />
          <div className="leaderboard-toolbar">
            <label className="leaderboard-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search by name"
                placeholder="Search by name…"
                value={query}
                onChange={(e) => {
                  updateFilter("q", e.target.value);
                  setSelected(null);
                  setStatus("");
                }}
              />
            </label>
            <button
              className="button secondary"
              disabled={loading}
              onClick={() => {
                setRefresh((value) => value + 1);
                setSelected(null);
                setStatus("");
              }}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
          </div>
          <p className="leaderboard-status" role="status">
            {loading ? "Loading rankings…" : status}
          </p>
          {error ? (
            <div className="empty-panel" role="alert">
              <Trophy size={30} aria-hidden="true" />
              <h2>Unable to load leaderboard</h2>
              <p>{error}</p>
            </div>
          ) : !loading && honorRow ? (
            <section className="leaderboard-honor" aria-label="Top of the board">
              <Trophy className="honor-trophy" size={22} aria-hidden="true" />
              <span className="rank rank-1">1</span>
              <Face row={honorRow} />
              <div className="leaderboard-row-main">
                <strong>{honorRow.name}</strong>
                <span className="people-badges">
                  <span className="rep-chip">{honorRow.scoreLabel}</span>
                  <span className="muted">{honorRow.detail}</span>
                </span>
              </div>
            </section>
          ) : !loading ? (
            <div className="empty-panel">
              <Trophy size={30} aria-hidden="true" />
              <h2>
                {rankingState === "insufficient_data"
                  ? "Insufficient ranking data for this period."
                  : query
                    ? "No results match your search."
                    : "No ranking data for this period."}
              </h2>
              <p>
                {rankingState === "insufficient_data" && availableFrom
                  ? `Rankings are available from ${availableFrom}.`
                  : query
                    ? "Try another name or clear the search field."
                    : `Nothing has been recorded for ${periodInfo.label.toLowerCase()} yet.`}
              </p>
            </div>
          ) : null}
          {rows.length > 0 &&
            (selectedRow ? (
              <section className="leaderboard-selected" aria-label="Selected entry">
                <Face row={selectedRow} />
                <div className="leaderboard-row-main">
                  <strong>{selectedRow.name}</strong>
                  <span className="muted">
                    {selectedRow.detail} · {selectedRow.scoreLabel}
                  </span>
                </div>
                <div className="leaderboard-buttons">
                  <button
                    className="button primary"
                    onClick={() => open("series", selectedRow)}
                  >
                    <BookOpen size={15} aria-hidden="true" />
                    View story
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => open("person", selectedRow)}
                  >
                    <User size={15} aria-hidden="true" />
                    View author
                  </button>
                </div>
              </section>
            ) : (
              <p className="leaderboard-hint muted">
                Select a row to open its story or author page.
              </p>
            ))}
          {rows.length > 0 && (
            <ol className="people-rows" aria-label={boardInfo.label}>
              {rows.map((row, i) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="leaderboard-row"
                    aria-pressed={selected === row.id}
                    onClick={() => {
                      setSelected(row.id);
                      setStatus("");
                    }}
                  >
                    <span className={`rank rank-${i + 1}`}>{i + 1}</span>
                    <Face row={row} />
                    <span className="leaderboard-row-main">
                      <span className="leaderboard-row-name">{row.name}</span>
                      <span className="people-badges">
                        <span className="rep-chip">{row.scoreLabel}</span>
                      </span>
                    </span>
                    <span className="leaderboard-row-detail">{row.detail}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {hasNext && (
            <div className="load-more">
              <button
                className="button secondary"
                disabled={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
