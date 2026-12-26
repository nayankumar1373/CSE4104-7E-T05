import type { Metadata } from "next";
import { PdfChatView } from "@/components/features/ai/PdfChatView";

export const metadata: Metadata = { title: "Chat with PDF" };

export default function PdfChatPage() {
  return <PdfChatView />;
}
