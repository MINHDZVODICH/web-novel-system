import { ReviewPage } from "@/components/public/post-page";
export const metadata = { title: "Review" };
export default async function Page({ params }: {
    params: Promise<{
        slug: string;
        id: string;
    }>;
}) { const { slug, id } = await params; return <ReviewPage medium="comic" slug={slug} id={id}/>; }
