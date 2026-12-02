import { LocalNovel } from "@/components/author/local-novel";
import { ReviewPage } from "@/components/public/post-page";
import { fetchPublicWork } from "@/features/catalog/public-catalog-adapter";
import { isLegacyLocalNovelId } from "@/lib/public-data";
export const metadata = { title: "Review" };
export default async function Page({
  params,
}: {
  params: Promise<{
    slug: string;
    id: string;
  }>;
}) {
  const { slug, id } = await params;
  if (isLegacyLocalNovelId(slug)) {
    const work = await fetchPublicWork("novel", slug).catch(() => null);
    if (!work) return <LocalNovel id={slug} reviewId={id} />;
  }
  return <ReviewPage medium="novel" slug={slug} id={id} />;
}
