"use client";
import Link from "next/link";
import { authorProfile, type Book } from "@/lib/public-data";
import { ShareButton } from "./share-button";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length)
    return "?";
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

function hueFor(value: string) {
  let hue = 0;
  for (const character of value)
    hue = (hue * 31 + character.charCodeAt(0)) % 360;
  return hue;
}

function bioFor(name: string, works: Book[]) {
  if (!works.length)
    return `No works by ${name} are included in this catalogue yet.`;
  const titles = works.slice(0, 2).map(work => `“${work.title}”`);
  const more = works.length > 2 ? ` and ${works.length - 2} more` : "";
  if (works.length === 1)
    return `${titles[0]} is the only work by ${name} included in this catalogue.`;
  return `${name} has ${works.length} works in this catalogue, including ${titles[0]} and ${titles[1]}${more}.`;
}

export function AuthorProfile({ slug }: {
  slug: string;
}) {
  const profile = authorProfile(slug);
  if (!profile)
    return null;
  const { name, works } = profile;
  const chapters = works.reduce((sum, work) => sum + (work.chapters || 0), 0);
  const rated = works.filter(work => work.rating > 0);
  const rating = rated.length ? rated.reduce((sum, work) => sum + work.rating, 0) / rated.length : 0;
  const hue = hueFor(slug);
  return <main className="main author-page" id="main-content">
    <article className="author-profile" aria-labelledby="author-name">
      <span className="author-avatar" aria-hidden="true" style={{ background: `linear-gradient(135deg, hsl(${hue} 68% 52%), hsl(${(hue + 45) % 360} 62% 38%))` }}>{initials(name)}</span>
      <div className="author-profile-body">
        <p className="author-kicker">Author profile</p>
        <h1 className="page-title" id="author-name">{name}</h1>
        <p className="author-bio">{bioFor(name, works)}</p>
        <dl className="author-stats">
          <div><dt>Works</dt><dd>{works.length}</dd></div>
          <div><dt>Chapters</dt><dd>{chapters.toLocaleString("en-US")}</dd></div>
          {rated.length > 0 && <div><dt>Average rating</dt><dd>{rating.toFixed(1)}</dd></div>}
        </dl>
        <div className="author-actions">
          <Link className="button secondary" href={`/authors/${encodeURIComponent(slug)}`}>Works by {name}</Link>
          <ShareButton path={`/u/${encodeURIComponent(slug)}`} name={name}/>
          <a className="button secondary" href={`https://chikari.moe/authors/${encodeURIComponent(slug)}`} target="_blank" rel="noreferrer noopener">View on chikari.moe</a>
        </div>
      </div>
    </article>
  </main>;
}
