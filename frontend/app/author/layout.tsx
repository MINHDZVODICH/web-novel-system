import { AuthorLayout } from "@/components/author/studio";
import "./studio.css";
export const metadata = { title: "My novels" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthorLayout>{children}</AuthorLayout>;
}
