import type { Metadata } from "next";
import { QuizTakeView } from "@/components/features/quizzes/QuizTakeView";

export const metadata: Metadata = { title: "Take quiz" };

export default function QuizTakePage() {
  return <QuizTakeView />;
}
