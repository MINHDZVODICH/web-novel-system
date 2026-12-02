import { notFound } from "next/navigation";
import { UserWorks } from "@/components/public/people";
import { universalFetcher } from "@/features/catalog/public-catalog-adapter";
import { ApiError, apiRequest } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) notFound();
  try {
    const { data: author } = await apiRequest<components["schemas"]["AuthorProfile"]>(
      `/authors/by-slug/${encodeURIComponent(slug)}`, { fetcher: universalFetcher },
    );
    return <UserWorks key={author.slug} authorSlug={author.slug} name={author.name} />;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }

  // Catalog work cards can use the owner's username when a credit has no author slug.
  if (!/^[A-Za-z0-9_]{1,22}$/.test(slug)) notFound();
  try {
    const { data: owner } = await apiRequest<components["schemas"]["PublicUser"]>(
      `/profiles/${encodeURIComponent(slug)}`, { fetcher: universalFetcher },
    );
    return <UserWorks key={owner.username} username={owner.username} name={owner.displayName || owner.username} />;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
