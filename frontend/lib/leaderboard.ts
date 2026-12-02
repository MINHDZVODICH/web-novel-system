import type { Person } from "@/lib/public-data";

export const boards = [
    { id: "reads", label: "Top reads", description: "Ranked by chapter reads counted in the selected period." },
    { id: "authors", label: "Top authors", description: "Ranked by the reads their series collected in the selected period." },
    { id: "featured", label: "Featured series", description: "The stories readers opened the most in the selected period." },
] as const;
export const periods = [
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
    { id: "month", label: "Last month" },
] as const;
export type BoardId = typeof boards[number]["id"];
export type PeriodId = typeof periods[number]["id"];
export type BoardRow = {
    id: string;
    kind: "person" | "series";
    name: string;
    href: string;
    score: number;
    scoreLabel: string;
    detail: string;
    person?: Person;
    image?: string;
};
