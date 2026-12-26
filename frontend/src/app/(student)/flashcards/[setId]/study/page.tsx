import type { Metadata } from "next";
import { FlashcardStudyView } from "@/components/features/flashcards/FlashcardStudyView";

export const metadata: Metadata = { title: "Study flashcards" };

export default function FlashcardStudyPage() {
  return <FlashcardStudyView />;
}
