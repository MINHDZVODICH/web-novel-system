import { notFound } from "next/navigation";
import { people } from "@/lib/public-data";
import { ProfileCollectionRoute } from "@/components/member/profile-route";
export default async function Page({ params }: {
    params: Promise<{
        username: string;
        collection: string;
    }>;
}) { const { username, collection } = await params; if (!["lists", "works", "followers", "following"].includes(collection)) notFound(); const person = people.find(p => p.username.toLowerCase() === username.toLowerCase()); return <ProfileCollectionRoute username={username} collection={collection} person={person || null}/>; }
