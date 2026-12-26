import type { Metadata } from "next";
import { QuizResultView } from "@/components/features/quizzes/QuizResultView";

export const metadata: Metadata = { title: "Quiz result" };

export default function QuizResultPage() {
  return <QuizResultView />;
}
