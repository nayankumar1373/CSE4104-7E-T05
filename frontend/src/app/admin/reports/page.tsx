import type { Metadata } from "next";
import { AdminReportsView } from "@/components/features/admin/AdminReportsView";

export const metadata: Metadata = { title: "Reports" };

export default function AdminReportsPage() {
  return <AdminReportsView />;
}
