import { LocalNovel } from "@/components/author/local-novel";
import { ReaderPage } from "@/components/public/reader-page";
import { isLegacyLocalNovelId } from "@/lib/public-data";
export const metadata = { title: "Reader" };

export default async function Page({ params }: {
  params: Promise<{ slug: string; chapter: string }>;
}) {
  const { slug, chapter } = await params;
  return (
    <ReaderPage
      medium="novel"
      slug={slug}
      number={chapter}
      fallback={isLegacyLocalNovelId(slug) ? <LocalNovel id={slug} number={chapter} /> : undefined}
    />
  );
}
