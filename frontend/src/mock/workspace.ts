import type {
  Activity,
  FlashcardSet,
  Note,
  Payment,
  ProgressSummary,
  Quiz,
  StudyDocument,
} from "@/types";

export const initialDocuments: StudyDocument[] = [
  {
    id: "doc_deadlocks",
    name: "OS_Lecture_05_Deadlocks.pdf",
    type: "pdf",
    meta: "48 pages",
    size: "3.2 MB",
    status: "ready",
    addedAt: "Today",
    usableIn: ["chat", "cards", "notes", "quiz"],
  },
  {
    id: "doc_yt_deadlock",
    name: "Deadlock in Operating System",
    type: "youtube",
    meta: "youtube.com/watch?v=deadlock-os",
    size: "14 min",
    status: "ready",
    addedAt: "Yesterday",
    usableIn: ["chat", "notes"],
  },
  {
    id: "doc_dbms",
    name: "DBMS_Normalization_Slides.pdf",
    type: "pdf",
    meta: "32 pages",
    size: "5.8 MB",
    status: "processing",
    progress: 64,
    addedAt: "Just now",
    usableIn: ["chat", "cards", "notes", "quiz"],
  },
  {
    id: "doc_er_img",
    name: "ER_diagram_page.png",
    type: "image",
    meta: "Handwritten page",
    size: "1.1 MB",
    status: "ready",
    addedAt: "3 days ago",
    usableIn: ["notes"],
  },
  {
    id: "doc_net_scan",
    name: "Networks_Chapter3_scan.pdf",
    type: "pdf",
    meta: "Could not read text",
    size: "9.7 MB",
    status: "failed",
    addedAt: "4 days ago",
    usableIn: ["chat", "cards", "notes", "quiz"],
    error: "Could not extract text from scanned PDF",
  },
];

export const initialFlashcardSets: FlashcardSet[] = [
  {
    id: "set_norm",
    title: "Normalization in DBMS",
    source: "topic",
    difficulty: "medium",
    createdAt: "just now",
    cards: [
      {
        id: "c1",
        question: "What is First Normal Form (1NF)?",
        answer: "Every attribute holds atomic (indivisible) values and there are no repeating groups.",
        status: "known",
      },
      {
        id: "c2",
        question: "What is atomicity in a relational table?",
        answer: "Each cell stores a single indivisible value rather than a list or nested set.",
        status: "known",
      },
      {
        id: "c3",
        question: "What is a candidate key?",
        answer: "A minimal set of attributes that uniquely identifies every tuple in a relation.",
        status: "known",
      },
      {
        id: "c4",
        question: "What is a partial dependency in a relation?",
        answer:
          "A non-key attribute depends on only part of a composite primary key. Removing it leads to 2NF.",
        status: "review",
      },
      {
        id: "c5",
        question: "When is a table in Second Normal Form (2NF)?",
        answer: "When it is in 1NF and every non-prime attribute is fully functionally dependent on the whole candidate key.",
        status: "new",
      },
      {
        id: "c6",
        question: "What is a transitive dependency?",
        answer: "When a non-key attribute depends on another non-key attribute (A → B → C).",
        status: "new",
      },
      {
        id: "c7",
        question: "When is a table in 3NF?",
        answer: "When it is in 2NF and has no transitive dependencies for non-prime attributes.",
        status: "new",
      },
      {
        id: "c8",
        question: "How is BCNF stricter than 3NF?",
        answer: "In BCNF, for every non-trivial dependency X → Y, X must be a superkey.",
        status: "new",
      },
      {
        id: "c9",
        question: "What is an update anomaly?",
        answer: "Inconsistency caused when redundant rows are only partially updated.",
        status: "new",
      },
      {
        id: "c10",
        question: "What defines lossless-join decomposition?",
        answer: "Joining the decomposed tables reconstructs the exact original relation with no spurious tuples.",
        status: "new",
      },
    ],
  },
  {
    id: "set_deadlock",
    title: "Deadlocks and Banker’s Algorithm",
    source: "document",
    sourceName: "from PDF",
    difficulty: "medium",
    createdAt: "2 days ago",
    cards: [
      {
        id: "d1",
        question: "Name the four Coffman conditions for deadlock.",
        answer: "Mutual exclusion, hold and wait, no preemption, and circular wait.",
        status: "known",
      },
      {
        id: "d2",
        question: "What is a safe state in Banker’s algorithm?",
        answer: "A state where a safe execution sequence exists allowing every process to finish without deadlock.",
        status: "known",
      },
      {
        id: "d3",
        question: "How is Need calculated in Banker’s algorithm?",
        answer: "Need[i] = Max[i] − Allocation[i] for each process i.",
        status: "known",
      },
      {
        id: "d4",
        question: "How can circular wait be prevented?",
        answer: "Impose a total ordering on resource types and require processes to request resources in increasing order.",
        status: "known",
      },
      {
        id: "d5",
        question: "When is a Resource-Allocation Graph guaranteed to have a deadlock?",
        answer: "When it contains a cycle and every resource type has only a single instance.",
        status: "new",
      },
    ],
  },
  {
    id: "set_tcp",
    title: "TCP vs UDP",
    source: "topic",
    difficulty: "easy",
    createdAt: "5 days ago",
    cards: [
      {
        id: "t1",
        question: "Is TCP connection-oriented or connectionless?",
        answer: "Connection-oriented — it establishes state via a three-way handshake (SYN, SYN-ACK, ACK).",
        status: "known",
      },
      {
        id: "t2",
        question: "Why do real-time voice/video apps often prefer UDP?",
        answer: "Lower header overhead and no head-of-line blocking from retransmissions.",
        status: "known",
      },
      {
        id: "t3",
        question: "What are the header sizes of UDP and TCP?",
        answer: "UDP has a fixed 8-byte header; TCP has a 20-byte minimum header (up to 60 bytes with options).",
        status: "known",
      },
      {
        id: "t4",
        question: "Which protocol provides flow and congestion control?",
        answer: "TCP provides both (sliding window rwnd + congestion window cwnd); UDP provides neither.",
        status: "known",
      },
    ],
  },
  {
    id: "set_sql",
    title: "SQL Joins & Indexing",
    source: "topic",
    difficulty: "medium",
    createdAt: "1 week ago",
    cards: [
      {
        id: "s1",
        question: "Difference between INNER JOIN and LEFT JOIN?",
        answer: "INNER JOIN keeps only matching rows; LEFT JOIN keeps all left-table rows with NULLs when unmatched.",
        status: "known",
      },
      {
        id: "s2",
        question: "Why use a B+ Tree index on a column?",
        answer: "Reduces equality and range lookups from O(N) full scan to O(log N) page reads.",
        status: "new",
      },
    ],
  },
];

export const initialNotes: Note[] = [
  {
    id: "note_norm",
    title: "Normalization in DBMS",
    source: "DBMS_Normalization_Slides.pdf",
    style: "concise",
    createdAt: "Just now",
    sections: [
      {
        heading: "1. Why normalize?",
        points: [
          "Reduces repeated data and update problems.",
          "Keeps data consistent across tables.",
        ],
      },
      {
        heading: "2. Normal forms",
        points: [
          "1NF – every column holds atomic values; no repeating groups.",
          "2NF – 1NF and no partial dependency on a composite key.",
          "3NF – 2NF and no transitive dependency.",
          "BCNF – every determinant is a candidate key.",
        ],
      },
      {
        heading: "3. Quick example",
        points: [
          "Student(ID, Name, Dept, DeptHead): DeptHead depends on Dept, so split into two tables.",
        ],
      },
    ],
  },
  {
    id: "note_deadlocks",
    title: "Deadlocks summary",
    source: "OS_Lecture_05_Deadlocks.pdf",
    style: "concise",
    createdAt: "2 days ago",
    sections: [
      {
        heading: "1. Four necessary conditions",
        points: [
          "Mutual exclusion – non-sharable resource held by one process.",
          "Hold and wait – holding a resource while waiting for another.",
          "No preemption – resources released only voluntarily.",
          "Circular wait – closed chain of waiting processes.",
        ],
      },
      {
        heading: "2. Handling strategies",
        points: [
          "Prevention: invalidate at least one Coffman condition.",
          "Avoidance: Banker’s algorithm checks for a safe sequence before granting.",
          "Detection & recovery: wait-for graph cycle check, then abort or preempt.",
        ],
      },
    ],
  },
  {
    id: "note_er",
    title: "ER diagram page (image)",
    source: "ER_diagram_page.png",
    style: "detailed",
    createdAt: "3 days ago",
    sections: [
      {
        heading: "1. Entities extracted",
        points: [
          "Student(StudentID PK, Name, Email, Batch)",
          "Course(CourseCode PK, Title, Credits)",
          "Enrollment(StudentID FK, CourseCode FK, Semester, Grade)",
        ],
      },
      {
        heading: "2. Cardinality rules",
        points: [
          "Many-to-many between Student and Course resolved through Enrollment associative entity.",
        ],
      },
    ],
  },
  {
    id: "note_tcp",
    title: "TCP three-way handshake",
    source: "Pasted lecture text",
    style: "concise",
    createdAt: "1 week ago",
    sections: [
      {
        heading: "1. Connection setup",
        points: [
          "SYN: client sends initial sequence number x.",
          "SYN-ACK: server replies with sequence y and ACK x + 1.",
          "ACK: client confirms with ACK y + 1; full-duplex stream begins.",
        ],
      },
    ],
  },
];

export const initialQuizzes: Quiz[] = [
  {
    id: "quiz_deadlocks",
    title: "Deadlocks",
    source: "OS_Lecture_05_Deadlocks.pdf",
    difficulty: "medium",
    questions: [
      {
        id: "dq1",
        prompt: "Which of the following is NOT one of the four necessary conditions for deadlock?",
        options: ["Mutual exclusion", "Starvation", "Hold and wait", "Circular wait"],
        correctIndex: 1,
        explanation: "The four conditions are mutual exclusion, hold and wait, no preemption, and circular wait.",
        difficulty: "easy",
      },
      {
        id: "dq2",
        prompt: "In a Resource-Allocation Graph with single-instance resources, a cycle means:",
        options: [
          "The system is in a safe state",
          "A deadlock might occur later",
          "A deadlock definitely exists",
          "No process is waiting",
        ],
        correctIndex: 2,
        explanation: "With single instances per resource type, a cycle is both necessary and sufficient for deadlock.",
        difficulty: "medium",
      },
      {
        id: "dq3",
        prompt: "Which technique grants a resource request only if the system stays in a safe state?",
        options: [
          "Deadlock detection",
          "Banker’s algorithm",
          "Round-robin scheduling",
          "Paging",
        ],
        correctIndex: 1,
        explanation: "Banker’s algorithm simulates allocation and verifies a safe execution sequence exists before granting.",
        difficulty: "medium",
      },
      {
        id: "dq4",
        prompt: "How is the Need matrix computed in Banker’s algorithm?",
        options: [
          "Max − Allocation",
          "Allocation + Available",
          "Available − Max",
          "Max + Allocation",
        ],
        correctIndex: 0,
        explanation: "Remaining need for process i is its declared maximum minus currently allocated instances.",
        difficulty: "easy",
      },
      {
        id: "dq5",
        prompt: "Ordering all resource types numerically breaks which deadlock condition?",
        options: ["Mutual exclusion", "No preemption", "Hold and wait", "Circular wait"],
        correctIndex: 3,
        explanation: "Requesting resources strictly in increasing order makes a closed waiting cycle impossible.",
        difficulty: "medium",
      },
    ],
    attempts: [
      {
        id: "att_d1",
        quizId: "quiz_deadlocks",
        takenAt: "Yesterday",
        answers: [1, 2, 1, 0, 2],
        score: 4,
        total: 5,
      },
    ],
  },
  {
    id: "quiz_norm",
    title: "Normalization basics",
    source: "DBMS_Normalization_Slides.pdf",
    difficulty: "medium",
    questions: [
      {
        id: "nq1",
        prompt: "What is the primary goal of database normalization?",
        options: [
          "Increase data redundancy for faster writes",
          "Eliminate redundancy and update anomalies",
          "Merge all tables into one large relation",
          "Replace primary keys with indexes",
        ],
        correctIndex: 1,
        explanation: "Normalization decomposes relations to remove redundant data and insertion/update/deletion anomalies.",
        difficulty: "easy",
      },
      {
        id: "nq2",
        prompt: "Which normal form removes partial dependencies?",
        options: ["1NF", "2NF", "3NF", "4NF"],
        correctIndex: 1,
        explanation: "2NF eliminates partial dependencies of non-prime attributes on part of a composite candidate key.",
        difficulty: "medium",
      },
      {
        id: "nq3",
        prompt: "If every determinant in a relation is a candidate key, the relation is in:",
        options: ["1NF", "2NF", "BCNF", "Unnormalized form"],
        correctIndex: 2,
        explanation: "Boyce-Codd Normal Form requires the left-hand side of every non-trivial FD to be a superkey.",
        difficulty: "hard",
      },
      {
        id: "nq4",
        prompt: "A table in 3NF must not contain which dependency?",
        options: [
          "Partial dependency",
          "Functional dependency on primary key",
          "Transitive dependency",
          "Atomic values",
        ],
        correctIndex: 2,
        explanation:
          "3NF requires 2NF and no transitive dependency, where a non-key attribute depends on another non-key attribute.",
        difficulty: "medium",
      },
      {
        id: "nq5",
        prompt: "What does atomic mean in 1NF?",
        options: [
          "Each cell holds a single indivisible value",
          "Transactions run in parallel",
          "Every column is a primary key",
          "Tables have at least two foreign keys",
        ],
        correctIndex: 0,
        explanation: "1NF disallows repeating groups or multi-valued attributes inside a single cell.",
        difficulty: "easy",
      },
    ],
    attempts: [
      {
        id: "att_n2",
        quizId: "quiz_norm",
        takenAt: "Today",
        answers: [1, 1, 2, 0, 0],
        score: 4,
        total: 5,
      },
      {
        id: "att_n1",
        quizId: "quiz_norm",
        takenAt: "3 days ago",
        answers: [1, 1, 0, 0, 0],
        score: 3,
        total: 5,
      },
    ],
  },
  {
    id: "quiz_tcp",
    title: "TCP vs UDP",
    source: "Computer Networks Topic",
    difficulty: "easy",
    questions: [
      {
        id: "tq1",
        prompt: "Which transport protocol uses a three-way handshake before sending data?",
        options: ["UDP", "TCP", "ICMP", "ARP"],
        correctIndex: 1,
        explanation: "TCP exchanges SYN, SYN-ACK, and ACK packets to synchronize sequence numbers.",
        difficulty: "easy",
      },
      {
        id: "tq2",
        prompt: "What is the fixed size of a UDP header?",
        options: ["4 bytes", "8 bytes", "20 bytes", "40 bytes"],
        correctIndex: 1,
        explanation: "UDP header has four 16-bit fields (source port, dest port, length, checksum) = 8 bytes.",
        difficulty: "easy",
      },
      {
        id: "tq3",
        prompt: "Which mechanism prevents a fast sender from overwhelming a slow receiver in TCP?",
        options: ["Flow control (sliding window)", "DNS lookup", "NAT", "MAC addressing"],
        correctIndex: 0,
        explanation: "TCP advertises the receiver window (rwnd) in every ACK for flow control.",
        difficulty: "medium",
      },
      {
        id: "tq4",
        prompt: "Which application typically uses UDP?",
        options: ["HTTPS web browsing", "Live DNS queries & VoIP", "SSH terminal", "SMTP email"],
        correctIndex: 1,
        explanation: "DNS and real-time voice avoid connection setup latency by using UDP.",
        difficulty: "easy",
      },
    ],
    attempts: [
      {
        id: "att_t1",
        quizId: "quiz_tcp",
        takenAt: "1 week ago",
        answers: [1, 2, 0, 1],
        score: 3,
        total: 4,
      },
    ],
  },
  {
    id: "quiz_sql",
    title: "SQL joins",
    source: "Database Systems Topic",
    difficulty: "medium",
    questions: [
      {
        id: "sq1",
        prompt: "Which SQL join returns all rows from the left table and matched rows from the right?",
        options: ["INNER JOIN", "LEFT OUTER JOIN", "RIGHT OUTER JOIN", "CROSS JOIN"],
        correctIndex: 1,
        explanation: "LEFT OUTER JOIN preserves every row of the left table, filling unmatched right columns with NULL.",
        difficulty: "easy",
      },
      {
        id: "sq2",
        prompt: "A CROSS JOIN between a 4-row table and a 5-row table produces how many rows?",
        options: ["4", "5", "9", "20"],
        correctIndex: 3,
        explanation: "CROSS JOIN produces the Cartesian product: 4 × 5 = 20 rows.",
        difficulty: "easy",
      },
      {
        id: "sq3",
        prompt: "Which clause filters grouped rows after aggregate functions are computed?",
        options: ["WHERE", "HAVING", "ORDER BY", "DISTINCT"],
        correctIndex: 1,
        explanation: "WHERE filters rows before grouping; HAVING filters groups after aggregation.",
        difficulty: "medium",
      },
      {
        id: "sq4",
        prompt: "Joining a table to itself requires:",
        options: ["Table aliases", "A trigger", "Two databases", "UNION ALL"],
        correctIndex: 0,
        explanation: "Self-joins distinguish the two references to the same table using aliases (e.g., e1 and e2).",
        difficulty: "medium",
      },
    ],
    attempts: [],
  },
];

export const initialActivities: Activity[] = [
  {
    id: "act_1",
    kind: "flashcards",
    title: "Created flashcard set “Normalization in DBMS”",
    detail: "10 cards · 20 min ago",
    when: "20 min ago",
    badge: "New",
  },
  {
    id: "act_2",
    kind: "quiz",
    title: "Completed quiz “Deadlocks” · 4 / 5",
    detail: "Yesterday",
    when: "Yesterday",
    badge: "80%",
  },
  {
    id: "act_3",
    kind: "chat",
    title: "Asked 6 questions in OS_Lecture_05_Deadlocks.pdf",
    detail: "Yesterday",
    when: "Yesterday",
  },
];

export type ProgressRange = "week" | "last-week" | "month" | "last-month";

export const progressByRange: Record<ProgressRange, ProgressSummary & { rangeLabel: string }> = {
  week: {
    rangeLabel: "Nov 23 – 29",
    activities: 18,
    activitiesDelta: 4,
    streak: 12,
    bestStreak: 15,
    avgQuizScore: 82,
    quizScoreDelta: 6,
    weeklyGoal: 10,
    weeklyDone: 6,
    perDay: [
      { day: "Mon", count: 3 },
      { day: "Tue", count: 4 },
      { day: "Wed", count: 2 },
      { day: "Thu", count: 5 },
      { day: "Fri", count: 3 },
      { day: "Sat", count: 1 },
      { day: "Sun", count: 0 },
    ],
    byType: [
      { type: "Flashcards", count: 7, color: "brand" },
      { type: "Quizzes", count: 5, color: "teal" },
      { type: "PDF chat", count: 4, color: "cyan" },
      { type: "Notes", count: 2, color: "orange" },
    ],
    calendar: {},
    streakDays: [true, true, true, true, true, false, false],
  },
  "last-week": {
    rangeLabel: "Nov 16 – 22",
    activities: 14,
    activitiesDelta: 2,
    streak: 7,
    bestStreak: 15,
    avgQuizScore: 76,
    quizScoreDelta: 3,
    weeklyGoal: 10,
    weeklyDone: 10,
    perDay: [
      { day: "Mon", count: 2 },
      { day: "Tue", count: 2 },
      { day: "Wed", count: 3 },
      { day: "Thu", count: 2 },
      { day: "Fri", count: 2 },
      { day: "Sat", count: 2 },
      { day: "Sun", count: 1 },
    ],
    byType: [
      { type: "Flashcards", count: 5, color: "brand" },
      { type: "Quizzes", count: 3, color: "teal" },
      { type: "PDF chat", count: 4, color: "cyan" },
      { type: "Notes", count: 2, color: "orange" },
    ],
    calendar: {},
    streakDays: [true, true, true, true, true, true, true],
  },
  month: {
    rangeLabel: "November 2026",
    activities: 64,
    activitiesDelta: 15,
    streak: 12,
    bestStreak: 15,
    avgQuizScore: 80,
    quizScoreDelta: 5,
    weeklyGoal: 10,
    weeklyDone: 10,
    perDay: [
      { day: "W1", count: 12 },
      { day: "W2", count: 15 },
      { day: "W3", count: 19 },
      { day: "W4", count: 18 },
    ],
    byType: [
      { type: "Flashcards", count: 24, color: "brand" },
      { type: "Quizzes", count: 16, color: "teal" },
      { type: "PDF chat", count: 15, color: "cyan" },
      { type: "Notes", count: 9, color: "orange" },
    ],
    calendar: {},
    streakDays: [true, true, true, true, true, false, false],
  },
  "last-month": {
    rangeLabel: "October 2026",
    activities: 52,
    activitiesDelta: 9,
    streak: 9,
    bestStreak: 15,
    avgQuizScore: 78,
    quizScoreDelta: 4,
    weeklyGoal: 10,
    weeklyDone: 8,
    perDay: [
      { day: "W1", count: 11 },
      { day: "W2", count: 14 },
      { day: "W3", count: 12 },
      { day: "W4", count: 15 },
    ],
    byType: [
      { type: "Flashcards", count: 19, color: "brand" },
      { type: "Quizzes", count: 13, color: "teal" },
      { type: "PDF chat", count: 12, color: "cyan" },
      { type: "Notes", count: 8, color: "orange" },
    ],
    calendar: {},
    streakDays: [true, true, true, true, false, true, false],
  },
};

export interface StudyCalendarCell {
  label: string;
  shortLabel?: string;
  count: number;
  level: 0 | 1 | 2 | 3;
}

function toLevel(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  if (count <= 1) return 1;
  if (count <= 3) return 2;
  return 3;
}

const monthCounts = [
  1, 2, 0, 3, 2, 1, 0, 2, 4, 3,
  2, 1, 0, 2, 3, 2, 2, 3, 2, 2,
  2, 1, 3, 4, 2, 5, 3, 1, 0, 3,
];

const lastMonthCounts = [
  2, 1, 0, 2, 3, 1, 0, 1, 2, 3,
  1, 0, 2, 3, 2, 1, 2, 0, 1, 3,
  2, 2, 1, 0, 3, 2, 4, 2, 1, 2,
];

export const studyCalendarByRange: Record<
  ProgressRange,
  { columns: number; cells: StudyCalendarCell[] }
> = {
  week: {
    columns: 7,
    cells: progressByRange.week.perDay.map((d, i) => ({
      label: `${d.day}, Nov ${23 + i}`,
      shortLabel: `${d.day} ${23 + i}`,
      count: d.count,
      level: toLevel(d.count),
    })),
  },
  "last-week": {
    columns: 7,
    cells: progressByRange["last-week"].perDay.map((d, i) => ({
      label: `${d.day}, Nov ${16 + i}`,
      shortLabel: `${d.day} ${16 + i}`,
      count: d.count,
      level: toLevel(d.count),
    })),
  },
  month: {
    columns: 10,
    cells: monthCounts.map((count, i) => ({
      label: `Nov ${i + 1}`,
      count,
      level: toLevel(count),
    })),
  },
  "last-month": {
    columns: 10,
    cells: lastMonthCounts.map((count, i) => ({
      label: `Oct ${i + 1}`,
      count,
      level: toLevel(count),
    })),
  },
};

/** 3 rows × 14 columns (6 weeks) deterministic intensity values (0..3) for Study calendar. */
export const studyCalendarLevels: number[] = [
  1, 2, 0, 3, 2, 1, 0, 1, 3, 3, 2, 1, 0, 1,
  2, 3, 2, 3, 3, 1, 0, 0, 1, 2, 3, 1, 2, 0,
  3, 2, 3, 2, 1, 0, 2, 2, 3, 3, 1, 2, 3, 1,
];

export const initialStudentPayments: Payment[] = [];

export interface HeatmapDay {
  dateLabel: string;
  monthIndex: number;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

const monthNames = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** Deterministic 52-week (364-day) study activity matrix ending Nov 29, 2026. */
export const yearlyStudyHeatmap: { weeks: HeatmapDay[][]; monthLabels: string[] } = (() => {
  const end = new Date(Date.UTC(2026, 10, 29)); // Sun Nov 29, 2026
  const totalDays = 52 * 7;
  const start = new Date(end.getTime() - (totalDays - 1) * 86400000);

  const weeks: HeatmapDay[][] = [];
  const monthLabels: string[] = [];
  let lastMonth = -1;

  for (let w = 0; w < 52; w++) {
    const col: HeatmapDay[] = [];
    for (let d = 0; d < 7; d++) {
      const idx = w * 7 + d;
      const dt = new Date(start.getTime() + idx * 86400000);
      const m = dt.getUTCMonth();

      if (d === 0) {
        if (m !== lastMonth) {
          monthLabels.push(monthNames[m]);
          lastMonth = m;
        } else {
          monthLabels.push("");
        }
      }

      // Deterministic pseudo-random study pattern with exam-season bursts + recent 12-day streak
      const seed = (w * 37 + d * 17 + m * 13) % 29;
      let count = 0;
      if (w >= 50 || (w === 49 && d >= 5)) {
        count = ((w + d) % 3) + 2;
      } else if (w >= 26 && w <= 31 && seed > 8) {
        count = (seed % 5) + 1;
      } else if (w >= 8 && w <= 13 && seed > 11) {
        count = (seed % 4) + 1;
      } else if (seed > 19) {
        count = (seed % 3) + 1;
      }

      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;

      col.push({
        dateLabel: dt.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }),
        monthIndex: m,
        count,
        level,
      });
    }
    weeks.push(col);
  }

  return { weeks, monthLabels };
})();

