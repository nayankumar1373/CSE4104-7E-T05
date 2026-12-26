import type { Metadata } from "next";
import { YoutubeChatView } from "@/components/features/ai/YoutubeChatView";

export const metadata: Metadata = { title: "Chat with YouTube" };

export default function YoutubeChatPage() {
  return <YoutubeChatView />;
}
