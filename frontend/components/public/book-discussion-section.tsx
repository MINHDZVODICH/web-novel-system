"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageSquare, Star } from "lucide-react";
import { Comments } from "./common";
import { ReviewCard } from "./review-card";
import { DiscussionSort } from "./discussion-sort";
import { Composer } from "../member/actions";
import type { useMember } from "../member/member-provider";
import type { useLocalAccount } from "@/lib/local-account";
import type { Comment } from "@/lib/public-data";

export type BookReviewItem = Comment & {
  score: number;
  commentCount: number;
};

export function BookDiscussionSection({
  path,
  initialTab = "comments",
  seedComments,
  seedCount,
  reviews,
  member,
  user,
}: {
  path: string;
  initialTab?: string;
  seedComments: Comment[];
  seedCount: number;
  reviews: BookReviewItem[];
  member: ReturnType<typeof useMember>;
  user: ReturnType<typeof useLocalAccount>["user"];
}) {
  const [tab, setTab] = useState(initialTab);
  const [writingReview, setWritingReview] = useState(false);
  const [reviewSort, setReviewSort] = useState("Top");

  useEffect(() => setTab(initialTab), [initialTab]);

  const sortedReviews = [...reviews].sort((a, b) =>
    reviewSort === "New"
      ? Date.parse(b.created) - Date.parse(a.created)
      : reviewSort === "Old"
        ? Date.parse(a.created) - Date.parse(b.created)
        : reviewSort === "Worst"
          ? a.score - b.score
          : b.score - a.score,
  );

  return (
    <section className="book-discussion">
      <div className="detail-tabs">
        <button
          className={tab === "comments" ? "active" : ""}
          onClick={() => setTab("comments")}
        >
          <MessageSquare size={17} />
          Comments{" "}
          <span>
            (
            {seedCount +
              member.data.posts.filter(
                (p) => p.kind === "comment" && p.scope === path,
              ).length}
            )
          </span>
        </button>
        <button
          className={tab === "reviews" ? "active" : ""}
          onClick={() => setTab("reviews")}
        >
          <Star size={17} />
          Reviews <span>({reviews.length})</span>
        </button>
      </div>
      {tab === "comments" ? (
        <Comments
          items={seedComments}
          total={seedCount}
          bookStyle
          scope={path}
        />
      ) : (
        <section className="reviews-list">
          <h2>
            <Star size={20} />
            Reviews <span className="comment-count">({reviews.length})</span>
          </h2>
          {user ? (
            <>
              <button
                className="button secondary"
                onClick={() => setWritingReview(!writingReview)}
              >
                {writingReview ? "Cancel" : "Write a review"}
              </button>
              {writingReview && (
                <Composer
                  scope={path}
                  kind="review"
                  onDone={() => setWritingReview(false)}
                />
              )}
            </>
          ) : (
            <p className="conversation-prompt">
              <Link href="/login">Log in</Link> to write a review.
            </p>
          )}
          <div className="comment-tools">
            <DiscussionSort
              label="Sort reviews"
              value={reviewSort}
              onChange={setReviewSort}
            />
          </div>
          {sortedReviews.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              href={
                path +
                "/reviews/" +
                (member.data.posts.some((p) => p.id === review.id)
                  ? "local-"
                  : "") +
                review.id
              }
            />
          ))}
        </section>
      )}
    </section>
  );
}
