import { AdminGate } from "@/components/admin/admin-gate";
import "./users/users.css";
import "./management.css";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminGate>{children}</AdminGate>;
}
