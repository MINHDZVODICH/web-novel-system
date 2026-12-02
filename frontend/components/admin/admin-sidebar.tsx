"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, ArrowLeft, FileText, Mail, MessageSquare, ShieldCheck, Users } from "lucide-react";

const links = [["Users", "/admin/users", Users], ["Feedback", "/admin/feedback", MessageSquare], ["Contact", "/admin/contact", Mail], ["Policy", "/admin/policy", FileText], ["Config", "/admin/config", Settings]] as const;

export function AdminSidebar() {
  const pathname = usePathname();
  return <aside className="member-sidebar admin-sidebar">
    <div className="admin-sidebar-heading"><ShieldCheck size={18} aria-hidden="true" /><span>Admin</span></div>
    <nav aria-label="Admin navigation">
      {links.map(([label, href, Icon]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}><Icon size={17} aria-hidden="true" />{label}</Link>)}
      <Link href="/"><ArrowLeft size={17} aria-hidden="true" />Back to reading</Link>
    </nav>
  </aside>;
}
