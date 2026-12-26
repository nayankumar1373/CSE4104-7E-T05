import type { Metadata } from "next";
import { DocumentDetailView } from "@/components/features/documents/DocumentDetailView";

export const metadata: Metadata = { title: "Document Viewer" };

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ docId: string }>;
}) {
  const { docId } = await params;
  return <DocumentDetailView docId={docId} />;
}
