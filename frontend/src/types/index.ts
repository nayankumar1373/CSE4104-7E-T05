/**
 * Domain types shared by mock data, services and UI.
 * These mirror the planned REST API payloads so the mock layer can be
 * swapped for real fetch() calls without touching components.
 */

export type ID = string;
export type ISODate = string;

/* ---------- Auth & account ---------- */

export type UserRole = "student" | "admin";
export type PlanId = "free" | "pro";
export type AccountStatus = "active" | "suspended";

export interface User {
  id: ID;
  name: string;
  email: string;
  role: UserRole;
  plan: PlanId;
  status: AccountStatus;
  joinedAt: ISODate;
  avatarUrl?: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
  remember?: boolean;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/* ---------- Plans & usage ---------- */

export interface Plan {
  id: PlanId;
  name: string;
  priceBdt: number;
  dailyLimit: number;
  maxFileMb: number;
  features: string[];
  userCount?: number;
}

export type UsageFeature = "flashcards" | "chat" | "quizNotes" | "youtube";

export interface DailyUsage {
  used: number;
  limit: number;
  byFeature: Record<UsageFeature, number>;
}

export type MobileBankingPlatform = "bkash" | "nagad" | "upay" | "rocket";
export type PaymentGateway = MobileBankingPlatform | "sslcommerz";
export type PaymentNumbers = Record<MobileBankingPlatform, string>;
export type PaymentStatus = "paid" | "failed" | "pending";

export interface Payment {
  id: ID;
  date: ISODate;
  userName: string;
  plan: PlanId;
  gateway: PaymentGateway;
  transactionId: string;
  senderNumber?: string;
  amountBdt: number;
  status: PaymentStatus;
  /** Epoch ms when the student submitted the manual payment (drives 12h countdown). */
  submittedAt?: number;
  subscriptionStatus?: string;
  endDate?: string | null;
}

/* ---------- Documents ---------- */

export type DocumentType = "pdf" | "image" | "youtube" | "web";
export type DocumentStatus = "ready" | "processing" | "failed";
export type KnowledgeStatus = "none" | "pending" | "processing" | "ready" | "failed";
export type StudyTool = "chat" | "cards" | "notes" | "quiz";

export interface StudyDocument {
  id: ID;
  name: string;
  type: DocumentType;
  meta: string; // "48 pages", "14 min", "Handwritten page"
  size: string; // "3.2 MB", "14 min"
  status: DocumentStatus;
  progress?: number;
  knowledgeStatus?: KnowledgeStatus;
  knowledgeProgress?: number;
  addedAt: string;
  usableIn: StudyTool[];
  usedIn?: StudyTool[];
  error?: string;
}

/* ---------- Flashcards ---------- */

export type Difficulty = "easy" | "medium" | "hard";
export type CardStatus = "new" | "known" | "review";

export interface Flashcard {
  id: ID;
  question: string;
  answer: string;
  status: CardStatus;
}

export interface FlashcardSet {
  id: ID;
  title: string;
  source: "topic" | "text" | "document";
  sourceName?: string;
  difficulty: Difficulty;
  createdAt: string;
  cards: Flashcard[];
  status?: "ready" | "processing";
  targetCount?: number;
}

/* ---------- Notes ---------- */

export type NoteStyle = "concise" | "detailed";

export interface NoteSection {
  heading: string;
  points: string[];
}

export interface Note {
  id: ID;
  title: string;
  source: string;
  style: NoteStyle;
  createdAt: string;
  sections: NoteSection[];
  status?: "ready" | "processing";
  targetStyle?: NoteStyle;
}

/* ---------- Quizzes ---------- */

export interface QuizQuestion {
  id: ID;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
}

export interface QuizAttempt {
  id: ID;
  quizId: ID;
  takenAt: string;
  answers: (number | null)[];
  score: number;
  total: number;
}

export interface Quiz {
  id: ID;
  title: string;
  source: string;
  difficulty: Difficulty;
  questions: QuizQuestion[];
  attempts: QuizAttempt[];
  status?: "ready" | "processing";
  targetCount?: number;
}

/* ---------- Chat (PDF, YouTube) ---------- */

export interface Citation {
  page: number;
  quote: string;
}

export interface ChatMessage {
  id: ID;
  role: "user" | "assistant";
  content: string;
  bullets?: { text: string; page?: number }[];
  citations?: Citation[];
  timestamps?: { time: string; text: string }[];
  notFound?: boolean;
  createdAt: string;
}

export interface PdfChatThread {
  id: ID;
  title: string;
  docNames: string[];
  updatedAt: string;
  messages: ChatMessage[];
}

export interface YoutubeChatThread {
  id: ID;
  title: string;
  documentId?: ID;
  video: VideoInfo;
  updatedAt: string;
  messages: ChatMessage[];
  noteId?: ID;
  flashcardSetId?: ID;
  quizId?: ID;
  status?: "ready" | "processing";
}

export interface VideoInfo {
  id: ID;
  url: string;
  title: string;
  duration: string;
  language: string;
  words: number;
  summary: string;
  keyPoints: { time: string; text: string }[];
  summaryLoaded?: boolean;
}

/* ---------- Progress & activity ---------- */

export type ActivityKind = "flashcards" | "quiz" | "chat" | "notes";

export interface Activity {
  id: ID;
  kind: ActivityKind;
  title: string;
  detail: string;
  when: string;
  badge?: string;
}

export interface ProgressSummary {
  activities: number;
  activitiesDelta: number;
  streak: number;
  bestStreak: number;
  avgQuizScore: number;
  quizScoreDelta: number;
  weeklyGoal: number;
  weeklyDone: number;
  perDay: { day: string; count: number }[];
  byType: { type: string; count: number; color: string }[];
  calendar: Record<string, number>; // ISO date -> activity count
  streakDays: boolean[]; // last 7 days, Mon..Sun
}

/* ---------- Admin ---------- */

export interface AdminUserRow extends User {
  planName?: "Free" | "Pro" | "Tester" | "Admin";
  requests7d: number;
}

export interface AdminKpis {
  totalUsers: number;
  proUsers: number;
  freeUsers: number;
  testerUsers?: number;
  newSignups: number;
  signupsDelta: number;
  aiRequestsToday: number;
  avgPerActiveUser: number;
  errors24h: number;
  errorRate: number;
}

export interface SystemEvent {
  id: ID;
  time: string;
  event: string;
  module: string;
  status: "recovered" | "error" | "ok";
}

export type ReportType = "usage" | "growth" | "payments";
export type ReportFormat = "json" | "csv" | "pdf";
