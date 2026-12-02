import { findAuthor, people } from "@/lib/public-data";
import { ProfileRoute } from "@/components/member/profile-route";

export async function generateMetadata({ params }: {
    params: Promise<{
        username: string;
    }>;
}) {
    const { username } = await params;
    const person = people.find(p => p.username.toLowerCase() === username.toLowerCase());
    return { title: person?.username || findAuthor(username)?.name || username };
}

export default async function Page({ params }: {
    params: Promise<{
        username: string;
    }>;
}) {
    const { username } = await params;
    const person = people.find(p => p.username.toLowerCase() === username.toLowerCase());
    return <ProfileRoute person={person || null} username={username}/>;
}
