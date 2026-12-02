import { notFound, redirect } from "next/navigation";
import { MemberPage } from "@/components/member/pages";
export default async function Page({ params }: { params: Promise<{ segments: string[] }> }) {
  const { segments } = await params; const [section, id] = segments;
  if (section === "reviews" && segments.length === 1) redirect("/profile/posts");
  if (!["bookmarks", "lists", "saved-lists", "history", "customization", "connections", "devices", "early-access", "badges", "blocked-users", "comments", "posts", "saved-posts"].includes(section) || segments.length > 2 || id && !(section === "lists" && /^\d+$/.test(id) || section === "bookmarks" && id === "import")) notFound();
  return <MemberPage section={section} id={id}/>;
}
