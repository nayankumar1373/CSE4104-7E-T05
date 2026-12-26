import type { Metadata } from "next";
import { AppLayout } from "@/components/layout/AppLayout";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · EduNexa AI" } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppLayout variant="admin">{children}</AppLayout>;
}
