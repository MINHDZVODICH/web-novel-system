import catalog from "@/data/catalog.json";
import periods from "@/data/periods.json";
import { library } from "./public-data";
export type Series = {
    slug: string;
    title: string;
    image: string;
    type: string;
    rating: number;
    views: string;
    status: string;
    chapters: number | null;
    latestChapter: number | null;
    medium?: "comic" | "novel";
};
export type ShelfData = {
    title: string;
    href: string;
    items: Series[];
    medium?: "comic" | "novel";
};
export type ListData = (typeof catalog.lists)[number]["items"][number];
export const sections: ShelfData[] = catalog.sections;
export const listSections = catalog.lists;
export const chat = catalog.chat;
export const periodRankings: Record<string, Record<string, Series[]>> = periods;
export const allSeries = [...new Map([...sections.flatMap(s => s.items), ...Object.values(periodRankings).flatMap(s => Object.values(s).flat()), ...library].map(s => [(s.medium || "comic") + ":" + s.slug, s])).values()];
export const browseLinks = [
    ["Home", "/"], ["Trending", "/search?sort=trending"],
    ["Popular", "/search?sort=popular"], ["Top Rated", "/search?sort=top_rated"],
    ["Complete & Bingeable", "/search?sort=bingeable"],
    ["Most Bookmarked", "/search?sort=most_bookmarked"],
    ["Recently added", "/search?sort=added"],
    ["Leaderboard", "/leaderboard"], ["User Lists", "/lists"], ["Novels", "/novels"],
    ["Continue reading", "/continue-reading"],
    ["Advanced search", "/search"], ["Random", "/search?sort=random"],
];
export const moreLinks = [
    ["Request a series", "/request"],
    ["Contact", "/contact"], ["Rules", "/rules"],
    ["Privacy policy", "/privacy"],
];
