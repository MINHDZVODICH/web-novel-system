import { ReaderPage } from "@/components/public/reader-page";
export const metadata = { title: "Reader" };
export default async function Page({ params }: {
    params: Promise<{
        slug: string;
        chapter: string;
    }>;
}) { const { slug, chapter } = await params; return <ReaderPage medium="comic" slug={slug} number={chapter}/>; }
