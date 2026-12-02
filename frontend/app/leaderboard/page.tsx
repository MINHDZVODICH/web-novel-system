import { Suspense } from "react";
import { LeaderboardView } from "@/components/public/leaderboard";
export const metadata = { title: "Leaderboard" };
export default function Page() { return <Suspense fallback={<main id="main-content"><h1>Leaderboard</h1></main>}><LeaderboardView /></Suspense>; }
