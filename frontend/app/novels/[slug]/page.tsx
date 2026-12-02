import { LocalNovel } from "@/components/author/local-novel";
import { BookPage } from "@/components/public/book-page";
import { fetchPublicWork } from "@/features/catalog/public-catalog-adapter";
import { isLegacyLocalNovelId } from "@/lib/public-data";

export async function generateMetadata({
  params,
}: {
  params: Promise<{
    slug: string;
  }>;
}) {
  const { slug } = await params;
  const work = await fetchPublicWork("novel", slug).catch(() => null);
  return {
    title: work?.title || (isLegacyLocalNovelId(slug) ? "Local novel" : "Novel not found"),
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    tab?: string;
  }>;
}) {
  const { slug } = await params;
  const { tab } = await searchParams;
  return (
    <BookPage
      medium="novel"
      slug={slug}
      tab={tab}
      fallback={isLegacyLocalNovelId(slug) ? <LocalNovel id={slug} tab={tab} /> : undefined}
    />
  );
}
