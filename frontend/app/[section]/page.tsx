import { notFound, redirect } from "next/navigation";
const sorts: Record<string, string> = { trending: "trending", popular: "popular", "top-rated": "top_rated", bingeable: "bingeable", "recently-updated": "updated", "recently-added": "added" };
export default async function Page({ params }: {
    params: Promise<{
        section: string;
    }>;
}) { const { section } = await params; if (!Object.hasOwn(sorts, section))
    notFound(); redirect("/search?sort=" + sorts[section]); }
