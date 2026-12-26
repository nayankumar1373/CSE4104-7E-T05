import type {
  AdminKpis,
  AdminUserRow,
  ChatMessage,
  Payment,
  PdfChatThread,
  ReportType,
  SystemEvent,
  VideoInfo,
  YoutubeChatThread,
} from "@/types";

/* ---------- PDF Chat ---------- */

export interface PdfSourcePage {
  page: number;
  totalPages: number;
  heading: string;
  leadBeforeHighlight: string;
  highlighted: string;
  leadAfterHighlight: string;
  items: string[];
}

export const pdfPagesByDoc: Record<string, Record<number, PdfSourcePage>> = {
  "OS_Lecture_05_Deadlocks.pdf": {
    12: {
      page: 12,
      totalPages: 48,
      heading: "3.2 Necessary Conditions for Deadlock",
      leadBeforeHighlight: "A deadlock can arise only if ",
      highlighted: "four conditions hold simultaneously in a system",
      leadAfterHighlight: ":",
      items: [
        "1. Mutual exclusion – at least one resource must be held in a non-sharable mode.",
        "2. Hold and wait – a process holding at least one resource is waiting to acquire additional resources held by other processes.",
        "3. No preemption – a resource can be released only voluntarily by the process holding it.",
        "4. Circular wait – a set of waiting processes {P0, P1, …, Pn} exists such that P0 waits for P1, …",
      ],
    },
    13: {
      page: 13,
      totalPages: 48,
      heading: "3.3 Resource-Allocation Graph & Circular Wait",
      leadBeforeHighlight: "When every resource type has ",
      highlighted: "exactly one instance, a cycle implies deadlock",
      leadAfterHighlight: ".",
      items: [
        "No preemption means an allocated resource cannot be forcibly reclaimed by the scheduler.",
        "Circular wait closes the dependency chain: P0 → R1 → P1 → R0 → P0.",
        "Breaking any single condition prevents a deadlock from forming.",
      ],
    },
    18: {
      page: 18,
      totalPages: 48,
      heading: "4.1 Deadlock Avoidance & Safe State",
      leadBeforeHighlight: "A state is safe if the system can ",
      highlighted: "allocate resources to each process in some safe order",
      leadAfterHighlight: " and still avoid a deadlock.",
      items: [
        "Safe sequence <P1, P3, P4, P2, P0> satisfies Need[i] ≤ Work at every step.",
        "An unsafe state is not necessarily deadlocked, but may lead to deadlock.",
      ],
    },
  },
};

export const initialPdfMessages: ChatMessage[] = [
  {
    id: "pm_1",
    role: "user",
    content: "What are the four necessary conditions for a deadlock?",
    createdAt: "2:10 PM",
  },
  {
    id: "pm_2",
    role: "assistant",
    content: "A deadlock can occur only when all four conditions hold at the same time:",
    bullets: [
      { text: "Mutual exclusion – a resource is used by one process at a time", page: 12 },
      { text: "Hold and wait – a process holds one resource and waits for another", page: 12 },
      { text: "No preemption – resources cannot be taken away", page: 13 },
      { text: "Circular wait – processes wait for each other in a cycle", page: 13 },
    ],
    citations: [
      {
        page: 12,
        quote: "“A deadlock can arise only if four conditions hold simultaneously in a system…”",
      },
    ],
    createdAt: "2:10 PM",
  },
  {
    id: "pm_3",
    role: "user",
    content: "Who invented the Banker’s algorithm?",
    createdAt: "2:12 PM",
  },
  {
    id: "pm_4",
    role: "assistant",
    content: "I could not find this in OS_Lecture_05_Deadlocks.pdf. Try rephrasing your question.",
    notFound: true,
    createdAt: "2:12 PM",
  },
];

export const initialPdfChats: PdfChatThread[] = [
  {
    id: "chat_deadlocks",
    title: "Deadlock Conditions & Banker’s Algorithm",
    docNames: ["OS_Lecture_05_Deadlocks.pdf"],
    updatedAt: "2:12 PM",
    messages: initialPdfMessages,
  },
  {
    id: "chat_dbms_os",
    title: "Exam Prep: Deadlocks + Normalization",
    docNames: ["OS_Lecture_05_Deadlocks.pdf", "DBMS_Normalization_Slides.pdf"],
    updatedAt: "Yesterday",
    messages: [
      {
        id: "dm_1",
        role: "user",
        content: "Compare 2NF and 3NF in simple terms.",
        createdAt: "Yesterday",
      },
      {
        id: "dm_2",
        role: "assistant",
        content: "Both remove redundant dependencies, at different levels:",
        bullets: [
          { text: "2NF removes partial dependencies on a composite key", page: 12 },
          { text: "3NF removes transitive dependencies between non-key attributes", page: 13 },
        ],
        createdAt: "Yesterday",
      },
    ],
  },
];

export const pdfPromptChips = [
  "Summarise chapter",
  "Explain circular wait",
  "Give an example",
];

/* ---------- YouTube Chat ---------- */

export const defaultVideo: VideoInfo = {
  id: "vid_deadlock",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  title: "Deadlock in Operating System – Explained",
  duration: "14:22",
  language: "English",
  words: 2480,
  summary:
    "This lecture explains what a deadlock is, the four necessary conditions, and three ways to handle it: prevention, avoidance with the Banker’s algorithm, and detection with recovery.",
  keyPoints: [
    { time: "01:12", text: "A deadlock is a state where processes wait for each other forever." },
    {
      time: "03:40",
      text: "Four conditions must hold: mutual exclusion, hold and wait, no preemption, circular wait.",
    },
    { time: "07:05", text: "Prevention breaks at least one of the four conditions." },
    {
      time: "10:30",
      text: "The Banker’s algorithm grants a request only if the system stays in a safe state.",
    },
  ],
};

export const initialYoutubeChats: YoutubeChatThread[] = [
  {
    id: "ychat_deadlock",
    title: "Deadlock in Operating System – Explained",
    video: defaultVideo,
    updatedAt: "Today",
    messages: [
      {
        id: "yt_m1",
        role: "assistant",
        content:
          "Transcript indexed! Ask anything about this lecture — every answer references the video timestamp.",
        createdAt: "Today",
      },
    ],
  },
  {
    id: "ychat_banker",
    title: "Banker’s Algorithm & Safe State Walkthrough",
    video: {
      ...defaultVideo,
      id: "vid_banker",
      url: "https://www.youtube.com/watch?v=banker-os",
      title: "Banker’s Algorithm Worked Example",
      duration: "11:08",
      words: 1940,
    },
    updatedAt: "Yesterday",
    messages: [
      {
        id: "yt_b1",
        role: "user",
        content: "What is a safe state?",
        createdAt: "Yesterday",
      },
      {
        id: "yt_b2",
        role: "assistant",
        content:
          "At 10:30, a safe state means there exists at least one safe sequence where every process can finish without deadlock.",
        createdAt: "Yesterday",
      },
    ],
  },
];

/* ---------- Admin Mock Data ---------- */

export type AdminRange = "7d" | "30d" | "custom";

export const adminOverviewByRange: Record<
  AdminRange,
  {
    kpis: AdminKpis;
    signupsPerDay: { day: string; signups: number }[];
    usageByFeature: { feature: string; count: number }[];
  }
> = {
  "7d": {
    kpis: {
      totalUsers: 1284,
      proUsers: 96,
      freeUsers: 1188,
      newSignups: 142,
      signupsDelta: 18,
      aiRequestsToday: 3906,
      avgPerActiveUser: 3.0,
      errors24h: 12,
      errorRate: 0.3,
    },
    signupsPerDay: [
      { day: "Mon", signups: 14 },
      { day: "Tue", signups: 18 },
      { day: "Wed", signups: 17 },
      { day: "Thu", signups: 25 },
      { day: "Fri", signups: 22 },
      { day: "Sat", signups: 30 },
      { day: "Sun", signups: 28 },
    ],
    usageByFeature: [
      { feature: "Chat with PDF", count: 1420 },
      { feature: "Flashcards", count: 980 },
      { feature: "Chat with YouTube", count: 760 },
      { feature: "Quiz / Notes", count: 520 },
    ],
  },
  "30d": {
    kpis: {
      totalUsers: 1284,
      proUsers: 96,
      freeUsers: 1188,
      newSignups: 498,
      signupsDelta: 24,
      aiRequestsToday: 3906,
      avgPerActiveUser: 3.4,
      errors24h: 12,
      errorRate: 0.3,
    },
    signupsPerDay: [
      { day: "W1", signups: 98 },
      { day: "W2", signups: 116 },
      { day: "W3", signups: 134 },
      { day: "W4", signups: 150 },
    ],
    usageByFeature: [
      { feature: "Chat with PDF", count: 5840 },
      { feature: "Flashcards", count: 4190 },
      { feature: "Chat with YouTube", count: 3120 },
      { feature: "Quiz / Notes", count: 2290 },
    ],
  },
  custom: {
    kpis: {
      totalUsers: 1284,
      proUsers: 96,
      freeUsers: 1188,
      newSignups: 215,
      signupsDelta: 12,
      aiRequestsToday: 3906,
      avgPerActiveUser: 3.1,
      errors24h: 12,
      errorRate: 0.3,
    },
    signupsPerDay: [
      { day: "Nov 15", signups: 32 },
      { day: "Nov 18", signups: 41 },
      { day: "Nov 21", signups: 44 },
      { day: "Nov 24", signups: 46 },
      { day: "Nov 27", signups: 52 },
    ],
    usageByFeature: [
      { feature: "Chat with PDF", count: 2680 },
      { feature: "Flashcards", count: 1920 },
      { feature: "Chat with YouTube", count: 1410 },
      { feature: "Quiz / Notes", count: 990 },
    ],
  },
};

export const initialSystemEvents: SystemEvent[] = [
  {
    id: "ev_1",
    time: "14:12",
    event: "OpenAI timeout, switched to Gemini fallback",
    module: "AI Gateway",
    status: "recovered",
  },
  {
    id: "ev_2",
    time: "13:47",
    event: "PDF text extraction failed (scanned file)",
    module: "Documents",
    status: "error",
  },
  {
    id: "ev_3",
    time: "11:20",
    event: "Daily quota reset job completed for 1,284 accounts",
    module: "Scheduler",
    status: "ok",
  },
];

export const initialAdminUsers: AdminUserRow[] = [
  {
    id: "au_1",
    name: "Nayan Kumar Mayra",
    email: "nayan@student.nubtk.edu",
    role: "student",
    plan: "free",
    status: "active",
    joinedAt: "12 Oct 2026",
    requests7d: 96,
  },
  {
    id: "au_2",
    name: "Ishani Roy Chowdhury",
    email: "ishani@student.nubtk.edu",
    role: "student",
    plan: "pro",
    status: "active",
    joinedAt: "14 Oct 2026",
    requests7d: 412,
  },
  {
    id: "au_3",
    name: "Mohua Kabir Mumu",
    email: "mohua@student.nubtk.edu",
    role: "student",
    plan: "free",
    status: "active",
    joinedAt: "15 Oct 2026",
    requests7d: 74,
  },
  {
    id: "au_4",
    name: "Rafi Ahmed",
    email: "rafi@example.com",
    role: "student",
    plan: "free",
    status: "suspended",
    joinedAt: "02 Nov 2026",
    requests7d: 0,
  },
  {
    id: "au_5",
    name: "Sadia Nahar",
    email: "sadia@example.com",
    role: "student",
    plan: "pro",
    status: "active",
    joinedAt: "05 Nov 2026",
    requests7d: 288,
  },
  {
    id: "au_6",
    name: "Tanvir Hasan",
    email: "tanvir@student.nubtk.edu",
    role: "student",
    plan: "free",
    status: "active",
    joinedAt: "10 Nov 2026",
    requests7d: 53,
  },
  {
    id: "au_7",
    name: "Farhana Akter",
    email: "farhana@student.nubtk.edu",
    role: "student",
    plan: "pro",
    status: "active",
    joinedAt: "18 Nov 2026",
    requests7d: 318,
  },
];

export const initialAdminPayments: Payment[] = [
  {
    id: "ap_1",
    date: "25 Nov",
    userName: "Ishani Roy Chowdhury",
    plan: "pro",
    gateway: "bkash",
    transactionId: "TXN-90A1…",
    amountBdt: 199,
    status: "paid",
  },
  {
    id: "ap_2",
    date: "24 Nov",
    userName: "Sadia Nahar",
    plan: "pro",
    gateway: "sslcommerz",
    transactionId: "TXN-77C4…",
    amountBdt: 199,
    status: "paid",
  },
  {
    id: "ap_3",
    date: "22 Nov",
    userName: "Tanvir Hasan",
    plan: "pro",
    gateway: "bkash",
    transactionId: "TXN-31D8…",
    amountBdt: 199,
    status: "failed",
  },
];

export interface ReportTableData {
  title: string;
  columns: string[];
  rows: string[][];
}

export const reportsByType: Record<ReportType, ReportTableData> = {
  usage: {
    title: "Preview: Usage report",
    columns: ["Feature", "Requests", "Unique users", "Avg. latency", "Error rate"],
    rows: [
      ["Chat with PDF", "8,420", "610", "3.1 s", "0.4%"],
      ["Flashcards", "5,980", "702", "6.8 s", "0.2%"],
      ["Chat with YouTube", "4,560", "488", "2.7 s", "0.3%"],
      ["Quiz Generator", "2,310", "396", "7.9 s", "0.5%"],
      ["Magic Notes", "1,870", "301", "5.2 s", "0.6%"],
    ],
  },
  growth: {
    title: "Preview: User growth report",
    columns: ["Week", "New sign-ups", "Active students", "Free → Pro upgrades", "Retention"],
    rows: [
      ["Week 1 (01–07 Nov)", "104", "790", "19", "88.2%"],
      ["Week 2 (08–14 Nov)", "118", "865", "23", "89.5%"],
      ["Week 3 (15–21 Nov)", "134", "940", "26", "91.0%"],
      ["Week 4 (22–27 Nov)", "142", "1,028", "28", "92.4%"],
    ],
  },
  payments: {
    title: "Preview: Payments report",
    columns: ["Gateway", "Transactions", "Paid", "Failed", "Revenue (BDT)"],
    rows: [
      ["bKash (sandbox)", "68", "63", "5", "৳12,537"],
      ["SSLCommerz (sandbox)", "35", "33", "2", "৳6,567"],
      ["Total", "103", "96", "7", "৳19,104"],
    ],
  },
};
