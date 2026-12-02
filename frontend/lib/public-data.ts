import chikariNovels from '@/data/public/chikari/chikari-novels.json';
import demoAccount from "@/data/public/demo/demo-account.json";
import authorsData from "@/data/public/reference/authors.json";
import readerReferenceData from "@/data/public/reference/reader-reference.json";
import joyboyData from "@/data/public/reference/joyboy-profile.json";
import referenceData from "@/data/public/reference/book-reference.json";
import catalog from "@/data/public/reference/catalog.json";
import detailData from "@/data/public/reference/details.json";
import listData from "@/data/public/reference/lists.json";
import peopleData from "@/data/public/reference/people.json";
import readerData from "@/data/public/reference/readers.json";
export type Medium = "comic" | "novel";
export type Book = {
    workId?: string;
    id: number;
    slug: string;
    title: string;
    medium: Medium;
    image: string;
    type: string;
    language?: string;
    rating: number;
    views: string;
    viewCount: number;
    status: string;
    chapters: number | null;
    latestChapter: number | null;
    year: number | null;
    genres: string[];
    updated: string;
};
export type RichNode = {
    type: string;
    text?: string;
    content?: RichNode[];
    attrs?: Record<string, unknown>;
    marks?: {
        type: string;
        attrs?: {
            href?: string;
        };
    }[];
};
export type Person = {
    username: string;
    avatar: string;
    color: string;
    colors?: string[];
    angle?: number;
    font: string;
    shape?: string;
    ring?: boolean;
    nameStyle?: string;
    reputation: number;
    followers: number | null;
    following: number | null;
    secondsRead: number | null;
    badges: {
        label: string;
        group: string;
        icon: string;
    }[];
};
export type Comment = {
    id: number;
    author: Person | null;
    body: string;
    doc: RichNode | null;
    title: string;
    score: number;
    replyCount: number;
    commentCount: number;
    rating: number | null;
    created: string;
    kind: string;
    board: string;
    boardName: string;
    seriesTitle: string;
    image: string;
    replies: Comment[];
    comments?: Comment[];
    age?: string;
    parentId?: number | null;
    unavailable?: boolean;
};
export type ReadingList = {
    id: number;
    slug: string;
    href: string;
    title: string;
    description: string;
    creator: string;
    owner: Person | null;
    images: string[];
    views: number;
    likes: number;
    saves: number;
    count: number;
    comments: number;
    created: string;
    genres: {
        name: string;
        slug: string;
        count: number;
    }[];
    items: Book[];
};
export type BookDetail = Omit<Book, "chapters" | "genres"> & {
    sourceUrl?: string;
    fetchedAt?: string;
    sourceRating?: number | null;
    isNsfw?: boolean;
    chapterCount: number;
    banner: string;
    description: string;
    year: number | null;
    authors: {
        name: string;
        slug: string;
        role: string;
    }[];
    tags: {
        id: number;
        name: string;
    }[];
    genres: {
        slug: string;
        name: string;
    }[];
    altTitles: string[];
    ratingCount: number;
    bookmarkCount?: number;
    chapters: {
        id?: string;
        number: number;
        title: string;
        created: string;
    }[];
    reviews: Comment[];
    comments: Comment[];
};
export type ReaderChapter = {
    workId?: string;
    chapterId?: string;
    medium: Medium;
    slug: string;
    seriesTitle: string;
    title: string;
    number: number;
    prev: number | null;
    next: number | null;
    latest: number;
    pages: string[];
    pageCount: number;
    preview: boolean;
    referenceLayout?: boolean;
    paragraphs?: string[];
    comments: Comment[];
};
export type PublicProfile = Person & {
    banner: string;
    bio: string;
    bioDoc: RichNode | null;
    joined: string;
    views: number;
    stats: Record<string, unknown>;
    history: unknown[];
};
export const bookReference = { ...referenceData, book: referenceData.book as Book, comments: referenceData.comments as Comment[], reviews: referenceData.reviews as Comment[] };
export const library = [...catalog.series.filter(book => book.medium !== "novel"), ...chikariNovels.books] as Book[];
export const comicSorts: Record<string, string[]> = catalog.sorts;
const capturedNovels = chikariNovels.books as Book[];
export const novelSorts: Record<string, string[]> = {
 popular: [...capturedNovels].sort((a,b)=>b.viewCount-a.viewCount).map(b=>b.slug),
 top_rated: [...capturedNovels].sort((a,b)=>b.rating-a.rating).map(b=>b.slug),
 updated: [...capturedNovels].sort((a,b)=>b.updated.localeCompare(a.updated)).map(b=>b.slug),
};
export const genres = catalog.genres as {
    name: string;
    slug: string;
}[];
export const novelGenres = [...new Map(Object.values(chikariNovels.details).flatMap(d=>d.genres).map(g=>[g.slug,g])).values()] as {
    name: string;
    slug: string;
}[];
export const tags = catalog.tags as {
    id: number;
    name: string;
}[];
export const novelHome = [
 {slug:'popular',items:novelSorts.popular.slice(0,18)},
 {slug:'top-rated',items:novelSorts.top_rated.slice(0,18)},
 {slug:'recently-updated',items:novelSorts.updated.slice(0,18)},
];
export const author = catalog.author;
export type AuthorRef = {
    name: string;
    slug: string;
    role: string;
};
export const bookAuthors = {...authorsData.books,...Object.fromEntries(Object.entries(chikariNovels.details).map(([key,d])=>[key,d.authors]))} as unknown as Record<string, AuthorRef[]>;
export const authorIndex = {...authorsData.authors} as unknown as Record<string, {
    name: string;
    books: string[];
}>;
export const bookAuthorsOf = (book: {
    slug: string;
    medium?: string;
    type?: string;
}) => bookAuthors[bookKey(book)] || [];
for(const [key,d] of Object.entries(chikariNovels.details))for(const a of d.authors){
 const previous=authorIndex[a.slug];authorIndex[a.slug]={name:a.name,books:[...new Set([...(previous?.books||[]),key])]};
}
export const details = {...detailData,...chikariNovels.details} as unknown as Record<string, BookDetail>;
export const demoProfile = demoAccount.profile as unknown as PublicProfile;
const demoLists: ReadingList[] = ["Favorites", "Must reads", "Hidden gems", "Reading next"].map((title, index) => {
    const items = library.slice(index * 4, index * 4 + 4);
    const id = 900000001 + index;
    return { id, slug: `demo-${index + 1}`, href: `/lists/${id}-demo-${index + 1}`, title, description: "", creator: demoProfile.username, owner: demoProfile, images: items.map(book => book.image), views: [6000, 5000, 3200, 2900][index], likes: [45, 30, 11, 2][index], saves: 0, count: items.length, comments: 0, created: "", genres: [], items };
});
export const readingLists = [...listData.items as unknown as ReadingList[], ...demoLists];
export const listOrders: Record<string, number[]> = listData.orders;
export const userListIds = listData.userListIds;
export const userSavedIds = listData.userSavedIds;
export const people = [...peopleData.users, demoProfile] as Person[];
export const leaderboards = peopleData.leaderboard as Record<string, Person[]>;
export const profile = peopleData.profile as unknown as PublicProfile;
export const joyboyProfile = joyboyData as unknown as PublicProfile;
export const connections = peopleData.connections as Record<string, Person[]>;
export const readerReference = readerReferenceData;
const referenceChapterTitles = readerReference.chapters.map(chapter => {
    const months = Math.max(1, Math.round((Date.parse(bookReference.capturedAt) - Date.parse(chapter.created)) / 2629800000));
    const years = Math.round(months / 12);
    return { ...chapter, age: months < 12 ? `${months} month${months === 1 ? "" : "s"} ago` : `${years} year${years === 1 ? "" : "s"} ago` };
});
export const getBookChapters = (book: Pick<Book, "medium" | "slug">) => details[book.medium+":"+book.slug]?.sourceUrl ? details[book.medium+":"+book.slug].chapters.map(c=>({...c,age:c.created?new Date(c.created).toLocaleDateString():""})) : book.medium === "novel" && book.slug === readerReference.slug ? referenceChapterTitles : bookReference.chapters;
export const readerChapters = readerData as unknown as Record<string, ReaderChapter>;
export function visibleInDiscovery(book:{slug:string;medium?:string;type?:string},settings:{ratings:string[];excludedGenres:string[];excludedTags:string[]}){
  if(book.medium==="novel"||book.type==="novel")return true;
  const metadata=library.find(b=>b.medium==="comic"&&b.slug===book.slug);
  if(!settings.ratings.includes("safe"))return false;
  if(metadata?.genres.some(g=>settings.excludedGenres.includes(g)))return false;
  if(details["comic:"+book.slug]?.tags.some(t=>settings.excludedTags.includes(String(t.id))))return false;
  return true;
}
export const isLegacyLocalNovelId = (slug: string) => /^local-[a-f0-9-]+$/i.test(slug);

export const bookPath = (book: {
    slug: string;
    medium?: string;
    type?: string;
}) => `${book.medium === "novel" || book.type === "novel" ? "/novels" : "/series"}/${book.slug}`;
export const bookKey = (book: {
    slug: string;
    medium?: string;
    type?: string;
}) => book.medium === "novel" || book.type === "novel" ? `novel:${book.slug}` : book.slug;
export const compact = (value: number) => value >= 1000 ? `${(value / 1000).toFixed(1)}K` : String(value);
export function authorProfile(slug: string) {
    const captured = authorIndex[slug];
    const writer = Object.values(details).flatMap(d => d.authors).find(a => a.slug === slug);
    const name = captured?.name || (author?.slug === slug ? author.name : writer?.name);
    if (!name)
        return null;
    const keys = new Set(captured?.books || []);
    const works = library.filter(b => keys.has(bookKey(b)) || (author?.slug === slug ? author.items.includes(b.slug) : details[b.medium + ":" + b.slug]?.authors.some(a => a.slug === slug)));
    return { slug, name, works };
}
export const findAuthor = (username: string) => {
    const slug = Object.keys(authorIndex).find(key => key.toLowerCase() === username.toLowerCase());
    return slug ? authorProfile(slug) : null;
};
export const findBook = (medium: Medium, slug: string) => library.find(b => b.medium === medium && b.slug === slug);
export const findList = (id: string) => readingLists.find(l => String(l.id) === id.split("-")[0]);
export function localHref(href: string) {
    try {
        const url = new URL(href, "https://chikari.moe");
        return url.origin === "https://chikari.moe" ? url.pathname + url.search + url.hash : ["http:", "https:"].includes(url.protocol) ? url.href : "#";
    }
    catch {
        return "#";
    }
}
