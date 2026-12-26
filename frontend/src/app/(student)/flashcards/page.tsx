import type { Metadata } from "next";
import { FlashcardsView } from "@/components/features/flashcards/FlashcardsView";

export const metadata: Metadata = { title: "Flashcards" };

export default function FlashcardsPage() {
  return <FlashcardsView />;
}
