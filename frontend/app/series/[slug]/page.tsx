import { findBook } from "@/lib/public-data";
import { BookPage } from "@/components/public/book-page";
export async function generateMetadata({ params }: {
    params: Promise<{
        slug: string;
    }>;
}) {
    const { slug } = await params;
    return { title: findBook("comic", slug)?.title ?? "Series not found" };
}
export default async function SeriesPage({ params, searchParams }: {
    params: Promise<{
        slug: string;
    }>;
    searchParams: Promise<{
        tab?: string;
    }>;
}) {
    const { slug } = await params;
    const { tab } = await searchParams;
    return <BookPage medium="comic" slug={slug} tab={tab}/>;
}
