import type { Metadata } from "next";
import { NotesView } from "@/components/features/notes/NotesView";

export const metadata: Metadata = { title: "Magic Notes" };

export default function NotesPage() {
  return <NotesView />;
}
