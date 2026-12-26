/** Header search index + notification feed for the app shell. */

export interface SearchEntry {
  label: string;
  href: string;
  scope: "student" | "admin";
}

export const searchIndex: SearchEntry[] = [
  { label: "Dashboard", href: "/dashboard", scope: "student" },
  { label: "My Documents", href: "/documents", scope: "student" },
  { label: "Recents", href: "/recents", scope: "student" },
  { label: "OS_Lecture_05_Deadlocks.pdf", href: "/chat-pdf", scope: "student" },
  { label: "DBMS_Normalization_Slides.pdf", href: "/documents", scope: "student" },
  { label: "Flashcards: Normalization in DBMS", href: "/flashcards", scope: "student" },
  { label: "Flashcards: Deadlocks and Banker’s Algorithm", href: "/flashcards", scope: "student" },
  { label: "Note: Normalization in DBMS", href: "/notes", scope: "student" },
  { label: "Note: Deadlocks summary", href: "/notes", scope: "student" },
  { label: "Quiz: Deadlocks", href: "/quizzes", scope: "student" },
  { label: "Quiz: Normalization basics", href: "/quizzes", scope: "student" },
  { label: "Chat with YouTube", href: "/chat-youtube", scope: "student" },
  { label: "Progress", href: "/progress", scope: "student" },
  { label: "Plans & Usage", href: "/plans", scope: "student" },
  { label: "Payment History", href: "/payment-history", scope: "student" },
  { label: "Profile", href: "/profile", scope: "student" },
  { label: "Settings", href: "/settings", scope: "student" },
  { label: "Admin overview", href: "/admin", scope: "admin" },
  { label: "Users: Nayan Kumar Mayra", href: "/admin/users", scope: "admin" },
  { label: "Users: Ishani Roy Chowdhury", href: "/admin/users", scope: "admin" },
  { label: "Users: Rafi Ahmed (suspended)", href: "/admin/users", scope: "admin" },
  { label: "Payments: TXN-90A1", href: "/admin/plans", scope: "admin" },
  { label: "Plans & Payments", href: "/admin/plans", scope: "admin" },
  { label: "Reports", href: "/admin/reports", scope: "admin" },
  { label: "Event: OpenAI timeout", href: "/admin", scope: "admin" },
];

export const notificationsFeed = [
  { id: "n1", title: "Flashcards ready", body: "“Normalization in DBMS” · 10 cards", when: "20 min ago" },
  { id: "n2", title: "Document processed", body: "OS_Lecture_05_Deadlocks.pdf is ready", when: "2 h ago" },
  { id: "n3", title: "Keep your streak", body: "2 activities left for today’s goal", when: "Today" },
];
