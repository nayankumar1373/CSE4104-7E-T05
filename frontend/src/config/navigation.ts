import {
  IconBook2,
  IconBrain,
  IconCards,
  IconChartPie,
  IconClock,
  IconCreditCard,
  IconFileText,
  IconFiles,
  IconHome,
  IconLayoutDashboard,
  IconBrandYoutube,
  IconNotes,
  IconReceipt,
  IconReportAnalytics,
  IconSettings,
  IconUser,
  IconUsers,
  IconCrown,
  IconMessageCircle,
  type Icon,
} from "@tabler/icons-react";

export interface NavItem {
  label: string;
  href: string;
  icon: Icon;
  /** Extra path prefixes that should mark this item active. */
  match?: string[];
  /** Optional submenu items (e.g. mobile bottom tab popups). */
  children?: NavItem[];
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const studentNav: NavSection[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: IconLayoutDashboard },
      { label: "My Documents", href: "/documents", icon: IconFiles },
      { label: "Recents", href: "/recents", icon: IconClock },
    ],
  },
  {
    label: "Study tools",
    items: [
      { label: "Flashcards", href: "/flashcards", icon: IconCards },
      { label: "Chat with PDF", href: "/chat-pdf", icon: IconFileText },
      { label: "Chat with YouTube", href: "/chat-youtube", icon: IconBrandYoutube },
      { label: "Magic Notes", href: "/notes", icon: IconNotes },
      { label: "Quizzes", href: "/quizzes", icon: IconBrain },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Plans & Usage", href: "/plans", icon: IconCrown },
      { label: "Payment History", href: "/payment-history", icon: IconReceipt },
      { label: "Profile", href: "/profile", icon: IconUser },
      { label: "Settings", href: "/settings", icon: IconSettings },
    ],
  },
];

/** 5-tab mobile bottom bar (matches prototype). */
export const mobileTabs: NavItem[] = [
  { label: "Home", href: "/dashboard", icon: IconHome, match: ["/dashboard", "/recents"] },
  { label: "Documents", href: "/documents", icon: IconFiles },
  {
    label: "Study",
    href: "/study",
    icon: IconBook2,
    match: ["/study", "/flashcards", "/notes", "/quizzes"],
  },
  {
    label: "AI Chat",
    href: "/ai-chat",
    icon: IconMessageCircle,
    match: ["/ai-chat", "/chat-pdf", "/chat-youtube"],
  },
  {
    label: "Profile",
    href: "/profile",
    icon: IconUser,
    match: ["/profile", "/settings", "/plans", "/payment-history", "/progress", "/states"],
  },
];

export const adminNav: NavSection[] = [
  {
    label: "Administration",
    items: [
      { label: "Overview", href: "/admin", icon: IconChartPie },
      { label: "Users", href: "/admin/users", icon: IconUsers },
      { label: "Plans & Payments", href: "/admin/plans", icon: IconCreditCard },
      { label: "Reports", href: "/admin/reports", icon: IconReportAnalytics },
    ],
  },
];

export function isActive(pathname: string, item: NavItem): boolean {
  const prefixes = item.match ?? [item.href];
  return prefixes.some((p) =>
    p === "/admin" ? pathname === "/admin" : pathname === p || pathname.startsWith(`${p}/`),
  );
}
