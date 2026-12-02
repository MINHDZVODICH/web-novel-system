'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { AdvisorNovel } from '@/lib/story-advisor-catalog';
import { buildNovelHref } from '@/lib/story-advisor-catalog';

export type StoryAdvisorCardProps = {
  novel: AdvisorNovel;
  reasons: string[];
  onNavigate?: () => void;
};

export function StoryAdvisorCard({ novel, reasons, onNavigate }: StoryAdvisorCardProps) {
  const href = buildNovelHref(novel);
  const primaryAuthor = novel.authors[0]?.name || 'Unknown Author';
  const statusLabel = novel.status === 'completed' ? 'Completed' : novel.status === 'releasing' ? 'Ongoing' : novel.status;
  const chapterText = novel.chapterCount !== null ? `${novel.chapterCount} ${novel.chapterCount === 1 ? "chapter" : "chapters"}` : null;

  return (
    <div className="story-advisor-card">
      <Link href={href} className="advisor-card-cover" aria-label={`Open ${novel.title}`} onClick={() => onNavigate?.()}>
        {novel.image ? (
          <Image
            src={novel.image}
            alt={novel.title}
            width={52}
            height={78}
            className="advisor-cover-img"
          />
        ) : (
          <div className="advisor-cover-placeholder" />
        )}
      </Link>
      <div className="advisor-card-body">
        <h4 className="advisor-card-title"><Link href={href} onClick={() => onNavigate?.()}>{novel.title}</Link></h4>
        <div className="advisor-card-meta">
          <span>{primaryAuthor}</span>
          <span className="advisor-meta-dot">·</span>
          <span>{statusLabel}</span>
          {chapterText && (
            <>
              <span className="advisor-meta-dot">·</span>
              <span>{chapterText}</span>
            </>
          )}
        </div>
        {reasons.length > 0 && (
          <div className="advisor-card-reasons">
            {reasons.slice(0, 2).map((reason, idx) => (
              <span key={idx} className="advisor-reason-chip">
                {reason}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
