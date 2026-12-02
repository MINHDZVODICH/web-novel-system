"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocalAccount } from "@/lib/local-account";
import { useMember } from "./member/member-provider";
type Preferences = {
    bookmarks: string[];
    toggleBookmark: (slug: string) => void;
    types: string[];
    setTypes: (types: string[]) => void;
    medium: "comic" | "novel";
    setMedium: (medium: "comic" | "novel") => void;
    discovery: DiscoveryPreferences;
    setDiscovery: (value:DiscoveryPreferences)=>void;
};
export type DiscoveryPreferences={ratings:string[];excludedGenres:string[];excludedTags:string[];sectionOrder:string[];hiddenSections:string[]};
export const sectionNames=["Trending","Most Bookmarked","Keep track of everything you read","Popular","Top Rated","Complete & Bingeable","Latest Lists","Recently Updated","Recently Added","Popular Lists"];
const defaultDiscovery:DiscoveryPreferences={ratings:["safe","suggestive"],excludedGenres:[],excludedTags:[],sectionOrder:sectionNames,hiddenSections:[]};
const Context = createContext<Preferences | null>(null);
export const contentTypes = ["manga", "manhwa", "manhua", "oel"];
export function PreferencesProvider({ children }: {
    children: ReactNode;
}) {
    const { user } = useLocalAccount();
    const member = useMember();
    const [bookmarks, setBookmarks] = useState<string[]>([]);
    const [types, setTypes] = useState(contentTypes.slice(0,3));
    const [medium, setMedium] = useState<"comic" | "novel">("comic");
    const [discovery,setDiscovery]=useState<DiscoveryPreferences>(defaultDiscovery);
    useEffect(() => {
        try {
            const saved: unknown = JSON.parse(localStorage.getItem("chikari-bookmarks") || "[]");
            if (Array.isArray(saved))
                setBookmarks(saved.filter((s): s is string => typeof s === "string"));
            const savedTypes: unknown = JSON.parse(localStorage.getItem("chikari-types") || "null");
            if (Array.isArray(savedTypes))
                setTypes(savedTypes.filter((s): s is string => contentTypes.includes(s)));
            const storedMedium = localStorage.getItem("chikari-medium");
            if (storedMedium === "novel" || storedMedium === "comic")
                setMedium(storedMedium);
            const raw:unknown=JSON.parse(localStorage.getItem("chikari-discovery")||"null");
            if(raw&&typeof raw==="object"){
                const d=raw as Record<string,unknown>;
                const strings=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string").slice(0,1000):[];
                setDiscovery({ratings:Array.isArray(d.ratings)?strings(d.ratings).filter(s=>["safe","suggestive","erotica","pornographic"].includes(s)):defaultDiscovery.ratings,excludedGenres:strings(d.excludedGenres),excludedTags:strings(d.excludedTags),hiddenSections:strings(d.hiddenSections).filter(s=>sectionNames.includes(s)),sectionOrder:[...new Set([...strings(d.sectionOrder).filter(s=>sectionNames.includes(s)),...sectionNames])]});
            }
        }
        catch { /* Storage is optional when the browser blocks it. */ }
    }, []);
    useEffect(()=>{const read=()=>{try{const v=JSON.parse(localStorage.getItem("chikari-bookmarks")||"[]");if(Array.isArray(v))setBookmarks(v.filter((s):s is string=>typeof s==="string"));}catch{/* Preserve state. */}};window.addEventListener("chikari-bookmarks",read);return()=>window.removeEventListener("chikari-bookmarks",read);},[]);
    function toggleBookmark(slug: string) {
        if (user) { member.bookmark(slug, member.data.bookmarks[slug] ? null : "Planning"); return; }
        setBookmarks(previous => {
            const next = previous.includes(slug) ? previous.filter(s => s !== slug) : [...previous, slug];
            try {
                localStorage.setItem("chikari-bookmarks", JSON.stringify(next));
            }
            catch { /* Keep session state. */ }
            return next;
        });
    }
    function updateTypes(next: string[]) {
        setTypes(next);
        try {
            localStorage.setItem("chikari-types", JSON.stringify(next));
        }
        catch { /* Keep session state. */ }
    }
    function updateMedium(value: "comic" | "novel") {
        setMedium(value);
        try {
            localStorage.setItem("chikari-medium", value);
        }
        catch { /* Keep session state. */ }
    }
    function updateDiscovery(value:DiscoveryPreferences){setDiscovery(value);try{localStorage.setItem("chikari-discovery",JSON.stringify(value));}catch{/* Keep session preferences. */}}
    return <Context.Provider value={{ bookmarks: user ? Object.keys(member.data.bookmarks) : bookmarks, toggleBookmark, types, setTypes: updateTypes, medium, setMedium: updateMedium, discovery, setDiscovery:updateDiscovery }}>{children}</Context.Provider>;
}
export function usePreferences() {
    const context = useContext(Context);
    if (!context)
        throw new Error("PreferencesProvider is required");
    return context;
}
export function useSectionPresentation(name:string,enabled=true){const {discovery,medium}=usePreferences();const applies=enabled&&medium==="comic";return {hidden:applies&&discovery.hiddenSections.includes(name),style:applies?{order:Math.max(0,discovery.sectionOrder.indexOf(name))}:undefined};}
