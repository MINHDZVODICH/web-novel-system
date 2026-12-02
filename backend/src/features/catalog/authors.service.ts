import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import type { AuthorProfile } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { publicEligibility } from "../../shared/policies/public-work";

@Injectable()
export class AuthorsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  async getBySlug(rawSlug: string): Promise<AuthorProfile> {
    const slug = rawSlug.trim().toLowerCase();
    const [author] = await this.db.client.$queryRaw<
      Array<{
        id: string;
        slug: string;
        name: string;
        bio: string | null;
        user_id: string | null;
      }>
    >`
      SELECT id, slug, name, bio, user_id
      FROM authors
      WHERE LOWER(slug) = ${slug}
      LIMIT 1
    `;
    if (!author)
      throw new ApiFailure(404, "AUTHOR_404", "Author profile not found.");

    const [stats] = await this.db.client.$queryRaw<
      Array<{ works: bigint; chapters: bigint }>
    >`
      SELECT
        COUNT(DISTINCT w.id) AS works,
        COALESCE(SUM(w.published_chapter_count), 0) AS chapters
      FROM work_authors wa
      JOIN works w ON w.id = wa.work_id
      WHERE wa.author_id = ${author.id}::uuid
        AND ${publicEligibility("w")}
    `;

    let canFollow = false;
    if (author.user_id) {
      const [linked] = await this.db.client.$queryRaw<
        Array<{ status: string; public_profile: boolean | null }>
      >`
        SELECT u.status, (s.privacy->>'publicProfile')::boolean AS public_profile
        FROM users u
        LEFT JOIN user_settings s ON s.user_id = u.id
        WHERE u.id = ${author.user_id}::uuid
        LIMIT 1
      `;
      canFollow = linked?.status === "active" && linked.public_profile !== false;
    }

    return {
      id: author.id,
      slug: author.slug,
      name: author.name,
      bio: author.bio,
      userId: author.user_id,
      canFollow,
      publishedWorks: Number(stats?.works ?? 0),
      publishedChapters: Number(stats?.chapters ?? 0),
    };
  }
}
