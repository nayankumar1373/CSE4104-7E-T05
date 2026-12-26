import type { Metadata } from "next";
import { AdminUsersView } from "@/components/features/admin/AdminUsersView";

export const metadata: Metadata = { title: "User management" };

export default function AdminUsersPage() {
  return <AdminUsersView />;
}
