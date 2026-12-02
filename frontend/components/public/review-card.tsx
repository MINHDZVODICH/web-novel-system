"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type Comment } from "@/lib/public-data";
import { Avatar, PersonName, RichText, VoteActions } from "./common";

export function ReviewCard({ review, href, detail = false }: { review: Comment; href: string; detail?: boolean }) {
    const path = usePathname();
    const body = <RichText doc={review.doc} fallback={review.body}/>;
    return <article className={`review-card ${detail ? "review-detail-card" : "review-preview"}`}>
      <header className="review-card-header"><Avatar person={review.author} size={32}/><PersonName person={review.author}/><small>{review.age || "at capture"}</small><span className="review-score"><strong>{review.rating?.toFixed(1) ?? "—"}</strong> <span>/ 10</span></span></header>
      {review.title && <h3>{review.title}</h3>}
      {detail ? body : <Link href={href} className="review-body-link" aria-label="Read review →">{body}</Link>}
      <VoteActions target={detail ? path : href} score={review.score} comments={review.commentCount} href={detail ? "#review-comments" : href + "#review-comments"} likeIcons showSave={detail}/>
    </article>;
}
