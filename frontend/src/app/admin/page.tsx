import type { Metadata } from "next";
import { AdminOverviewView } from "@/components/features/admin/AdminOverviewView";

export const metadata: Metadata = { title: "Admin overview" };

export default function AdminOverviewPage() {
  return <AdminOverviewView />;
}
