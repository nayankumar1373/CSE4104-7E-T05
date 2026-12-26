import type { Metadata } from "next";
import { QuizzesView } from "@/components/features/quizzes/QuizzesView";

export const metadata: Metadata = { title: "Quizzes" };

export default function QuizzesPage() {
  return <QuizzesView />;
}
