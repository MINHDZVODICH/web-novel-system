import { notFound } from "next/navigation";
import { findList } from "@/lib/public-data";
import { ListDetailView } from "@/components/public/lists";
import { LocalListDetail } from "@/components/member/lists";
export default async function ListPage({ params }: {
    params: Promise<{
        slug: string;
    }>;
}) {
    const { slug } = await params;
    if (/^local-\d+$/.test(slug)) return <LocalListDetail id={slug.slice(6)}/>;
    const item = findList(slug);
    if (!item)
        notFound();
    return <ListDetailView item={item}/>;
}
