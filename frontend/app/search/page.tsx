import { Suspense } from "react";
import { SearchView } from "@/components/public/catalog-search";
export const metadata = { title: "Search" };
export default function SearchPage() {
    return <Suspense fallback={<main className="main" id="main-content"><h1 className="page-title">Search</h1></main>}><SearchView /></Suspense>;
}
