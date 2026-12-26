import type { Metadata } from "next";
import { ProgressView } from "@/components/features/progress/ProgressView";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <ProgressView title="" />;
}
