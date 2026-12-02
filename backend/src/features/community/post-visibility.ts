import { Prisma } from "@prisma/client";
import { publicEligibility } from "../../shared/policies/public-work";

/**
 * Single canonical visibility filter for retained story/chapter comments & reviews
 * (alias `p` = posts, `u` = author users).
 * Excludes standalone community boards, personal wall/user posts, and kind='post'.
 * Enforces 1-level thread hierarchy: replies require a visible, active, non-deleted root comment.
 */
export function postVisibilityWhere(viewerId?: string): Prisma.Sql {
  const notBlocked = viewerId
    ? Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM user_blocks ub
        WHERE (ub.blocker_id = ${viewerId}::uuid AND ub.blocked_id = p.author_id)
           OR (ub.blocker_id = p.author_id AND ub.blocked_id = ${viewerId}::uuid)
      )`
    : Prisma.empty;

  const parentNotBlocked = viewerId
    ? Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM user_blocks pub
        WHERE (pub.blocker_id = ${viewerId}::uuid AND pub.blocked_id = pp.author_id)
           OR (pub.blocker_id = pp.author_id AND pub.blocked_id = ${viewerId}::uuid)
      )`
    : Prisma.empty;

  return Prisma.sql`
    p.deleted_at IS NULL
    AND p.status = 'active'
    AND p.kind IN ('comment', 'review')
    AND p.target_type IN ('work', 'chapter')
    AND u.status = 'active'
    AND u.identity_state = 'ready'
    ${notBlocked}
    AND (
      p.parent_id IS NULL
      OR EXISTS (
        SELECT 1 FROM posts pp
        JOIN users pu ON pu.id = pp.author_id
        WHERE pp.id = p.parent_id
          AND pp.deleted_at IS NULL
          AND pp.status = 'active'
          AND pp.kind IN ('comment', 'review')
          AND pp.target_type IN ('work', 'chapter')
          AND pu.status = 'active'
          AND pu.identity_state = 'ready'
          ${parentNotBlocked}
          AND pp.parent_id IS NULL
      )
    )
    AND (
      (
        p.target_type = 'work'
        AND EXISTS (
          SELECT 1 FROM works w
          WHERE w.id::text = p.target_id AND ${publicEligibility("w")}
        )
      )
      OR (
        p.target_type = 'chapter'
        AND EXISTS (
          SELECT 1 FROM chapters c
          JOIN works w ON w.id = c.work_id
          JOIN chapter_revisions cr ON cr.id = c.published_revision_id
          WHERE c.id::text = p.target_id
            AND c.published_at IS NOT NULL
            AND c.published_revision_id IS NOT NULL
            AND cr.content->>'kind' = CASE WHEN w.medium = 'novel' THEN 'text' ELSE 'pages' END
            AND ${publicEligibility("w")}
        )
      )
    )
  `;
}

/**
 * Aggregates visible reply count for a post `p` according to the reply visibility predicate
 * (inactive authors excluded, blocked authors excluded for authenticated viewers).
 */
export function replyCountSql(viewerId?: string): Prisma.Sql {
  const blockFilter = viewerId
    ? Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM user_blocks ub
        WHERE (ub.blocker_id = ${viewerId}::uuid AND ub.blocked_id = r.author_id)
           OR (ub.blocker_id = r.author_id AND ub.blocked_id = ${viewerId}::uuid)
      )`
    : Prisma.empty;

  return Prisma.sql`(
    SELECT COUNT(*) FROM posts r
    JOIN users ru ON ru.id = r.author_id
    WHERE r.parent_id = p.id
      AND p.parent_id IS NULL
      AND r.deleted_at IS NULL
      AND r.status = 'active'
      AND r.kind IN ('comment', 'review')
      AND r.target_type IN ('work', 'chapter')
      AND ru.status = 'active'
      AND ru.identity_state = 'ready'
      ${blockFilter}
  )`;
}
