import { PublicLists } from "@/components/public/lists";
export const metadata = { title: "User Lists" };
export default async function ListsPage({ searchParams }: {
    searchParams: Promise<{
        sort?: string;
    }>;
}) {
    const { sort } = await searchParams;
    return <PublicLists initialSort={sort === "latest" ? "Latest" : "Popular"}/>;
}
