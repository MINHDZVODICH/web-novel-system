import { NovelStatistics, OwnedNovelPreview } from "@/components/author/preview-scenarios";
import { redirect, notFound } from "next/navigation";
import { CreateNovel } from "@/components/author/create-novel";
import { ManageNovel } from "@/components/author/manage-novel";
import { ChapterPreview } from "@/components/author/chapter-preview";
import { ChapterEditor } from "@/components/author/chapter-editor";

const isWorkId = (v: string) =>
  /^(local-[a-f0-9-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(
    v || "",
  );

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ segments: string[] }>;
  searchParams: Promise<{ draft?: string; token?: string }>;
}) {
  const { segments: s } = await params;
  if (s.length === 1 && s[0] === "write") redirect("/author");
  if (s.length === 3 && s[0] === "works" && s[2] === "stats" && isWorkId(s[1]))
    return <NovelStatistics id={s[1]} />;
  if (s.length === 1 && s[0] === "new")
    return <CreateNovel draftId={(await searchParams).draft} />;
  if (s[0] !== "works" || !isWorkId(s[1] || "")) notFound();
  if (s.length === 2) return <ManageNovel id={s[1]} />;
  if (s.length === 3 && s[2] === "novel-preview") return <OwnedNovelPreview id={s[1]} />;
  if (s.length === 3 && s[2] === "preview") return <ChapterPreview id={s[1]} />;
  if (s[2] === "write" && s.length <= 4)
    return <ChapterEditor id={s[1]} chapterId={s[3]} />;
  notFound();
}
