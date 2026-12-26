import type { Metadata } from "next";
import { RecentsView } from "@/components/features/dashboard/RecentsView";

export const metadata: Metadata = { title: "Recents" };

export default function RecentsPage() {
  return <RecentsView />;
}
