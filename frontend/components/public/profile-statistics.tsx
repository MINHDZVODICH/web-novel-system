"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useReadingHistory } from "@/lib/history";
import { bookKey, library, type Person, type PublicProfile } from "@/lib/public-data";
import type { components } from "@/shared/api/generated";
import type { MemberState } from "../member/member-provider";

const dayKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
const duration = (seconds: number) => seconds >= 3600 ? `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m` : seconds >= 60 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds)}s`;

export function ProfileStatistics({ own, data, person, sample, serverProfile = false, storedSample }: { storedSample?: components["schemas"]["ProfileSampleStatistics"]; serverProfile?: boolean; own: boolean; data?: MemberState; person: Person; sample?: PublicProfile }) {
  const { history } = useReadingHistory();
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => setToday(new Date()), []);
  const [period, setPeriod] = useState("30 days");
  const seed = [...person.username].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const sampleWorks = typeof sample?.stats?.series_read === "number" ? sample.stats.series_read : 8 + seed % 40;
  const sampleDownvotes = 5 + seed % 30;
  const sampleUpvotes = Math.max(0, person.reputation) + sampleDownvotes;
  const useSample = !data && !serverProfile;
  const sampleStats: Record<string, unknown> = useSample ? {
    seconds_read: person.secondsRead ?? 36000 + seed * 30, seconds_read_week: 1800 + seed % 7200, series_read: sampleWorks, chapters_read: sampleWorks * 25,
    bookmarks: Math.max(1, Math.round(sampleWorks * .6)), comments: 20 + seed % 500,
    read_streak: 2, read_streak_best: 7, rep_peak: person.reputation,
    upvotes: sampleUpvotes, downvotes: sampleDownvotes, avg_vote: 2.5,
    type_counts: [{ type: "novel", count: sampleWorks }],
    genre_counts: [{ name: "Fantasy", count: Math.max(1, Math.round(sampleWorks * .7)) }, { name: "Adventure", count: Math.max(1, Math.round(sampleWorks * .5)) }],
    reading_days: Array.from({ length: 24 }, (_, index) => ({ date: new Date(Date.UTC(2026, 9, 27 - index * 2)).toISOString().slice(0, 10), seconds: 300 + (seed + index * 97) % 3000 })),
    ...sample?.stats,
  } : storedSample ?? {};
  const num = (key: string) => typeof sampleStats[key] === "number" ? sampleStats[key] as number : undefined;
  const sampleDays = Array.isArray(sampleStats.reading_days) ? sampleStats.reading_days as {date: string; seconds: number}[] : [];
  const reading = data?.readingSeconds || Object.fromEntries(sampleDays.map(day => [day.date, day.seconds]));
  const total = data ? Object.values(reading).reduce((sum, value) => sum + value, 0) : num("seconds_read") ?? person.secondsRead;
  const days = today ? Array.from({ length: 371 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 370 + index);
    return { date, key: dayKey(date), seconds: reading[dayKey(date)] || 0 };
  }) : [];
  const weekSeconds = days.slice(-7).reduce((sum, day) => sum + day.seconds, 0);
  let streak = 0, bestStreak = 0, currentStreak = 0;
  for (const day of days) { streak = day.seconds > 0 ? streak + 1 : 0; bestStreak = Math.max(bestStreak, streak); }
  if (days.length) { const recent = days[days.length - 1].seconds ? days : days.slice(0, -1); for (let index = recent.length - 1; index >= 0 && recent[index].seconds > 0; index--) currentStreak++; }
  const entries = own ? history : [];
  const works = [...new Set(entries.map(entry => entry.key))];
  const books = library.filter(book => works.includes(bookKey(book)));
  const sampleCounts = (key: string, field: string) => Array.isArray(sampleStats[key]) ? (sampleStats[key] as Record<string, unknown>[]).filter(item => typeof item[field] === "string" && typeof item.count === "number").map(item => ({ name: item[field] as string, count: item.count as number })).slice(0, 5) : [];
  const medium = data ? ["novel", "comic"].map(name => ({ name, count: new Set(entries.filter(entry => entry.medium === name).map(entry => entry.key)).size })).filter(item => item.count) : sampleCounts("type_counts", "type");
  const genres = data ? [...new Set(books.flatMap(book => book.genres))].map(name => ({ name, count: books.filter(book => book.genres.includes(name)).length })).sort((a, b) => b.count - a.count).slice(0, 5) : sampleCounts("genre_counts", "name");
  if (data && !own && !data.visibility["Show statistics"]) return null;
  const value = (n: number | undefined) => n == null ? "—" : String(n);
  const countWorks = data ? own ? works.length : undefined : num("series_read");
  const sampleHistory = [{ date: "2026-09-27", rep: Math.round(person.reputation * .65) }, { date: "2026-10-07", rep: Math.round(person.reputation * .78) }, { date: "2026-10-17", rep: Math.round(person.reputation * .9) }, { date: "2026-10-27", rep: person.reputation }];
  const points = (storedSample?.reputation_history ?? (sample?.history?.length ? sample.history : useSample ? sampleHistory : [])).filter((item): item is {date: string; rep: number} => !!item && typeof item === "object" && typeof (item as {date?: unknown}).date === "string" && typeof (item as {rep?: unknown}).rep === "number").sort((a,b) => a.date.localeCompare(b.date));
  const latest = points.length ? Date.parse(points[points.length - 1].date) : 0;
  const shown = points.filter(point => period === "All" || Date.parse(point.date) >= latest - (period === "30 days" ? 30 : 365) * 86400000);
  const maxRep = Math.max(1, ...shown.map(point => point.rep));
  const path = shown.map((point, index) => `${shown.length === 1 ? 0 : index / (shown.length - 1) * 100},${95 - point.rep / maxRep * 90}`).join(" ");
  const stats = [
    { title: "Reading", rows: [["Time read", total == null ? "—" : duration(total)], ["This week", data || storedSample ? duration(weekSeconds) : num("seconds_read_week") == null ? "—" : duration(num("seconds_read_week")!)], ["Works read", value(countWorks)], ["Chapters read", value(data ? own ? entries.filter(entry => entry.percent >= 100).length : undefined : num("chapters_read"))], ["Bookmarks", value(data ? Object.keys(data.bookmarks).length : num("bookmarks"))], ["Reading streak", value(data || storedSample ? currentStreak : num("read_streak"))], ["Best streak", value(data || storedSample ? bestStreak : num("read_streak_best"))]] },
    { title: "Community", rows: [["Comments", value(data ? data.posts.filter(post => post.kind === "comment").length : num("comments"))], ["Followers", value(num("followers") ?? person.followers ?? (useSample ? 10 + seed % 100 : undefined))], ["Following", value(data ? data.followed.length : num("following") ?? person.following ?? (useSample ? 5 + seed % 80 : undefined))]] },
    { title: "Reputation", rows: [["Reputation", value(serverProfile ? storedSample?.reputation : person.reputation)], ["Peak reputation", value(num("rep_peak"))], ["Upvotes received", value(num("upvotes"))], ["Downvotes received", value(num("downvotes"))], ["Avg. comment score", value(num("avg_vote"))]] },
  ];
  return <div className="profile-statistics">
    <section className="profile-stat-panel" aria-label="Profile statistics">
      <h2>Reading statistics</h2>
      {(useSample || storedSample) && <p className="profile-sample-label">Sample data</p>}
      {(!data || own || data.visibility["Show reading log"]) && <div className="profile-reading-log">
        <div className="profile-stat-heading"><strong>{total == null ? "Reading time unavailable" : duration(total)}{(!serverProfile || storedSample) && ` · ${Object.values(reading).filter(value => value > 0).length} recorded days`}</strong>{own && <Link href="/profile/history"><CalendarDays size={14}/>Reading log</Link>}</div>
        <div className="profile-heatmap-scroll"><div className="profile-heatmap" aria-label="Reading activity over the last year">{days.map(day => <span key={day.key} title={`${day.key}: ${serverProfile && !storedSample ? "No data" : duration(day.seconds)}`} data-level={day.seconds === 0 ? 0 : day.seconds < 600 ? 1 : day.seconds < 1800 ? 2 : day.seconds < 3600 ? 3 : 4}/>)}</div></div>
        <div className="profile-heatmap-legend">Less <i data-level="0"/><i data-level="1"/><i data-level="2"/><i data-level="3"/><i data-level="4"/> More</div>
      </div>}
      <div className="profile-stat-columns">{stats.map(group => <div key={group.title}><h3>{group.title}</h3><dl>{group.rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>)}</div>
      <div className="profile-votes"><h3>Votes received</h3>{num("upvotes") == null ? <><div className="profile-stat-bar"/><p>Vote data is not available yet.</p></> : (() => { const up = num("upvotes") || 0, down = num("downvotes") || 0, percent = up + down ? up / (up + down) * 100 : 0; return <><div className="profile-stat-bar profile-vote-bar"><i style={{width:`${percent}%`}}/><i style={{width:`${up + down ? 100 - percent : 0}%`}}/></div><p className="profile-vote-legend"><span><i/> {up} upvotes</span><span><i/> {down} downvotes</span><span>{Math.round(percent)}% positive</span></p></>; })()}</div>
      {(own || !data) && <div className="profile-distributions">{[{title: "By medium", items: medium}, {title: "By genre", items: genres}].map(({title, items}) => { const totalCount = items.reduce((sum, item) => sum + item.count, 0); return <div key={title}><h3>{title}</h3>{items.length && totalCount ? <><div className="profile-stat-bar profile-distribution-bar" aria-hidden="true">{items.map((item, index) => <i key={item.name} className={`profile-color-${index % 5}`} style={{width:`${item.count / totalCount * 100}%`}}/>)}</div><div className="profile-distribution-list">{items.map((item, index) => <div className="profile-distribution" key={item.name}><span><i className={`profile-color-${index % 5}`}/>{item.name} <small>{item.count}</small></span><span>{Math.round(item.count / totalCount * 100)}%</span></div>)}</div></> : <p>No reading data yet.</p>}</div>; })}</div>}
    </section>
    <section className="profile-stat-panel profile-reputation"><div className="profile-stat-heading"><h2>Reputation</h2><div className="profile-period" aria-label="Reputation period">{["30 days", "All", "1 year"].map(value => <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value}</button>)}</div></div>{shown.length ? <div className="profile-chart"><svg role="img" aria-label="Reputation history" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points={`0,100 ${path} 100,100`}/><polyline points={path}/></svg><div><span>{shown[0].date}</span><span>{shown[shown.length - 1].date}</span></div></div> : <div className="profile-chart-empty">Reputation history is not available yet.</div>}</section>
  </div>;
}
