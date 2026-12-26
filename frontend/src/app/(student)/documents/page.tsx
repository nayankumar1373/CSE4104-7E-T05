import type { Metadata } from "next";
import { DocumentsView } from "@/components/features/documents/DocumentsView";

export const metadata: Metadata = { title: "My Documents" };

export default function DocumentsPage() {
  return <DocumentsView />;
}
