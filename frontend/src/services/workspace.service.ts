"use client";

import { apiRequest } from "@/lib/api-client";
import { openLimitModal } from "@/stores/session";
import type {
  Activity,
  ActivityKind,
  ApiResult,
  CardStatus,
  ChatMessage,
  Difficulty,
  DocumentType,
  Flashcard,
  FlashcardSet,
  KnowledgeStatus,
  Note,
  NoteSection,
  NoteStyle,
  Payment,
  PaymentGateway,
  PdfChatThread,
  Quiz,
  QuizAttempt,
  QuizQuestion,
  StudyDocument,
  StudyTool,
  YoutubeChatThread,
} from "@/types";

interface PagedResponse<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
}

/* ---------------- Formatters ---------------- */

function formatRelativeDate(iso?: string | null): string {
  if (!iso) return "Just now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function usableToolsForType(type: DocumentType): StudyTool[] {
  if (type === "pdf") return ["chat", "cards", "notes", "quiz"];
  if (type === "youtube") return ["chat", "notes"];
  if (type === "image") return ["notes"];
  return ["notes", "cards"];
}

/* ---------------- Documents ---------------- */

interface BackendDocument {
  document_id: string;
  title: string;
  source_type: DocumentType;
  storage_url?: string | null;
  source_url?: string | null;
  file_size_kb?: number | null;
  status: "processing" | "ready" | "failed";
  uploaded_at: string;
  chunk_count?: number;
  page_count?: number;
  used_in?: StudyTool[];
  knowledge_status?: KnowledgeStatus;
  knowledge_progress?: number;
  error?: string;
}

export function mapDocument(d: BackendDocument): StudyDocument {
  const size =
    d.file_size_kb != null
      ? d.file_size_kb >= 1024
        ? `${(d.file_size_kb / 1024).toFixed(1)} MB`
        : `${d.file_size_kb} KB`
      : d.source_type === "youtube"
        ? "YouTube"
        : "Web article";

  const meta =
    d.error ||
    (d.page_count
      ? `${d.page_count} ${d.page_count === 1 ? "page" : "pages"}`
      : d.source_url || (d.status === "ready" ? "Ready" : "Processing…"));

  return {
    id: d.document_id,
    name: d.title,
    type: d.source_type,
    meta,
    size,
    status: d.status,
    ...(d.knowledge_status ? { knowledgeStatus: d.knowledge_status } : {}),
    ...(typeof d.knowledge_progress === "number" ? { knowledgeProgress: d.knowledge_progress } : {}),
    addedAt: formatRelativeDate(d.uploaded_at),
    usableIn: usableToolsForType(d.source_type),
    usedIn: Array.isArray(d.used_in) ? d.used_in : [],
    ...(d.error ? { error: d.error } : {}),
  };
}

export async function fetchDocuments(): Promise<ApiResult<StudyDocument[]>> {
  const res = await apiRequest<PagedResponse<BackendDocument>>("GET", "/api/documents", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;
  return { ok: true, data: res.data.data.map(mapDocument) };
}

export async function uploadDocumentApi(params: {
  title: string;
  source_type: "pdf" | "image";
  storage_url: string;
  file_size_kb: number;
  file_base64?: string;
  original_format?: "pdf" | "docx" | "pptx" | "txt" | "md" | "image";
}): Promise<ApiResult<StudyDocument>> {
  const res = await apiRequest<BackendDocument>("POST", "/api/documents/upload", { body: params });
  if (!res.ok) return res;
  return { ok: true, data: mapDocument(res.data) };
}

export async function addYoutubeDocumentApi(url: string, title?: string): Promise<ApiResult<StudyDocument>> {
  const res = await apiRequest<BackendDocument>("POST", "/api/documents/youtube", {
    body: { url, ...(title ? { title } : {}) },
  });
  if (!res.ok) return res;
  return { ok: true, data: mapDocument(res.data) };
}

export async function addWebDocumentApi(url: string, title?: string): Promise<ApiResult<StudyDocument>> {
  const res = await apiRequest<BackendDocument>("POST", "/api/documents/web", {
    body: { url, ...(title ? { title } : {}) },
  });
  if (!res.ok) return res;
  return { ok: true, data: mapDocument(res.data) };
}

export async function renameDocumentApi(id: string, title: string): Promise<ApiResult<StudyDocument>> {
  const res = await apiRequest<BackendDocument>("PATCH", `/api/documents/${id}`, {
    body: { title },
  });
  if (!res.ok) return res;
  return { ok: true, data: mapDocument(res.data) };
}

export async function deleteDocumentApi(id: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/documents/${id}`);
}

export async function prepareDocumentApi(id: string): Promise<
  ApiResult<{
    document_id: string;
    knowledge_status: KnowledgeStatus;
    knowledge_progress: number;
  }>
> {
  return apiRequest("POST", `/api/documents/${id}/prepare`);
}

export interface BackendDocumentPage {
  page: number;
  section_title: string | null;
  content: string;
}

export interface BackendDocumentPagesResponse {
  document_id: string;
  title: string;
  total_pages: number;
  pages: BackendDocumentPage[];
}

export async function fetchDocumentPagesApi(
  documentId: string,
): Promise<ApiResult<BackendDocumentPagesResponse>> {
  return apiRequest<BackendDocumentPagesResponse>("GET", `/api/documents/${documentId}/pages`);
}

/* ---------------- Flashcards ---------------- */

interface BackendFlashcard {
  id?: string;
  card_id: string;
  question: string;
  answer: string;
  status: CardStatus;
  position?: number;
}

interface BackendFlashcardSet {
  id?: string;
  set_id: string;
  title: string;
  source?: "topic" | "text" | "document";
  source_type?: string;
  sourceName?: string;
  source_name?: string | null;
  difficulty?: Difficulty;
  createdAt?: string;
  created_at?: string;
  cards?: BackendFlashcard[];
}

export function mapFlashcard(c: BackendFlashcard): Flashcard {
  return {
    id: c.id || c.card_id,
    question: c.question,
    answer: c.answer,
    status: c.status,
  };
}

export function mapFlashcardSet(s: BackendFlashcardSet): FlashcardSet {
  const rawSrc = s.source || s.source_type;
  const source: FlashcardSet["source"] =
    rawSrc === "document" || rawSrc === "pdf"
      ? "document"
      : rawSrc === "text"
        ? "text"
        : "topic";
  return {
    id: s.id || s.set_id,
    title: s.title,
    source,
    sourceName: s.sourceName || s.source_name || undefined,
    difficulty: s.difficulty || "medium",
    createdAt: formatRelativeDate(s.createdAt || s.created_at),
    cards: (s.cards || []).map(mapFlashcard),
  };
}

export async function fetchFlashcardSets(): Promise<ApiResult<FlashcardSet[]>> {
  const res = await apiRequest<PagedResponse<BackendFlashcardSet>>("GET", "/api/flashcards/sets", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;

  // Hydrate full cards for each set in parallel
  const detailed = await Promise.all(
    res.data.data.map(async (item) => {
      const detail = await apiRequest<BackendFlashcardSet>(
        "GET",
        `/api/flashcards/sets/${item.set_id}`,
      );
      return detail.ok ? mapFlashcardSet(detail.data) : mapFlashcardSet(item);
    }),
  );
  return { ok: true, data: detailed };
}

export async function generateFlashcardsApi(params: {
  title?: string;
  source: "topic" | "text" | "document";
  topic?: string;
  text?: string;
  document_ids?: string[];
  difficulty: Difficulty;
  count: number;
}): Promise<ApiResult<FlashcardSet>> {
  const res = await apiRequest<BackendFlashcardSet>("POST", "/api/flashcards/generate", {
    body: params,
    onRateLimited: openLimitModal,
  });
  if (!res.ok) return res;
  return { ok: true, data: mapFlashcardSet(res.data) };
}

export async function updateFlashcardApi(
  cardId: string,
  patch: Partial<{ question: string; answer: string; status: CardStatus }>,
): Promise<ApiResult<Flashcard>> {
  const res = await apiRequest<BackendFlashcard>("PATCH", `/api/flashcards/cards/${cardId}`, {
    body: patch,
  });
  if (!res.ok) return res;
  return { ok: true, data: mapFlashcard(res.data) };
}

export async function deleteFlashcardApi(cardId: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/flashcards/cards/${cardId}`);
}

export async function renameFlashcardSetApi(setId: string, title: string): Promise<ApiResult<void>> {
  const res = await apiRequest("PATCH", `/api/flashcards/sets/${setId}`, { body: { title } });
  return res.ok ? { ok: true, data: undefined } : res;
}

export async function deleteFlashcardSetApi(setId: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/flashcards/sets/${setId}`);
}

/* ---------------- Quizzes ---------------- */

interface BackendQuizQuestion {
  id?: string;
  question_id: string;
  prompt?: string;
  question_text?: string;
  options: string[];
  correctIndex?: number;
  correct_option?: number;
  explanation?: string;
  difficulty?: Difficulty;
}

interface BackendQuizAttempt {
  id?: string;
  attempt_id: string;
  quizId?: string;
  quiz_id?: string;
  takenAt?: string;
  attempted_at?: string;
  answers?: (number | null)[];
  score: number;
  total: number;
  review?: {
    id?: string;
    question_id: string;
    prompt?: string;
    options?: string[];
    difficulty?: Difficulty;
    your_answer: number | null;
    correctIndex?: number;
    correct_option: number;
    is_correct: boolean;
    explanation?: string;
  }[];
}

interface BackendQuiz {
  id?: string;
  quiz_id: string;
  title: string;
  source?: string;
  difficulty?: Difficulty;
  questions?: BackendQuizQuestion[];
  attempts?: BackendQuizAttempt[];
}

export function mapQuizQuestion(q: BackendQuizQuestion, fallbackDiff: Difficulty): QuizQuestion {
  return {
    id: q.id || q.question_id,
    prompt: q.prompt || q.question_text || "",
    options: q.options,
    correctIndex: q.correctIndex ?? q.correct_option ?? -1,
    explanation: q.explanation || "",
    difficulty: q.difficulty || fallbackDiff,
  };
}

export function mapQuizAttempt(a: BackendQuizAttempt, quizId: string): QuizAttempt {
  return {
    id: a.id || a.attempt_id,
    quizId: a.quizId || a.quiz_id || quizId,
    takenAt: formatRelativeDate(a.takenAt || a.attempted_at),
    answers: Array.isArray(a.answers) ? a.answers : [],
    score: a.score,
    total: a.total,
  };
}

export function mapQuiz(q: BackendQuiz): Quiz {
  const diff = q.difficulty || "medium";
  const quizId = q.id || q.quiz_id;
  return {
    id: quizId,
    title: q.title,
    source: q.source || "Topic",
    difficulty: diff,
    questions: (q.questions || []).map((qn) => mapQuizQuestion(qn, diff)),
    attempts: (q.attempts || []).map((a) => mapQuizAttempt(a, quizId)),
  };
}

export async function fetchQuizzes(): Promise<ApiResult<Quiz[]>> {
  const res = await apiRequest<PagedResponse<BackendQuiz>>("GET", "/api/quizzes", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;

  const detailed = await Promise.all(
    res.data.data.map(async (item) => {
      const detail = await apiRequest<BackendQuiz>("GET", `/api/quizzes/${item.quiz_id}`);
      return detail.ok ? mapQuiz(detail.data) : mapQuiz(item);
    }),
  );
  return { ok: true, data: detailed };
}

export async function generateQuizApi(params: {
  title?: string;
  source: "topic" | "text" | "document";
  topic?: string;
  text?: string;
  document_ids?: string[];
  difficulty: Difficulty;
  count: number;
}): Promise<ApiResult<Quiz>> {
  const res = await apiRequest<BackendQuiz>("POST", "/api/quizzes/generate", {
    body: params,
    onRateLimited: openLimitModal,
  });
  if (!res.ok) return res;
  return { ok: true, data: mapQuiz(res.data) };
}

export async function submitQuizAttemptApi(
  quizId: string,
  answers: (number | null)[],
): Promise<ApiResult<{ attempt: QuizAttempt; revealedQuestions: Map<string, { correctIndex: number; explanation: string }> }>> {
  const res = await apiRequest<BackendQuizAttempt>("POST", `/api/quizzes/${quizId}/attempts`, {
    body: { answers },
  });
  if (!res.ok) return res;

  const revealed = new Map<string, { correctIndex: number; explanation: string }>();
  for (const r of res.data.review || []) {
    revealed.set(r.id || r.question_id, {
      correctIndex: r.correctIndex ?? r.correct_option,
      explanation: r.explanation || "",
    });
  }
  return {
    ok: true,
    data: {
      attempt: mapQuizAttempt(res.data, quizId),
      revealedQuestions: revealed,
    },
  };
}

export async function renameQuizApi(quizId: string, title: string): Promise<ApiResult<void>> {
  const res = await apiRequest("PATCH", `/api/quizzes/${quizId}`, { body: { title } });
  return res.ok ? { ok: true, data: undefined } : res;
}

export async function deleteQuizApi(quizId: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/quizzes/${quizId}`);
}

/* ---------------- Chat with PDF ---------------- */

interface BackendChatMessage {
  id?: string;
  message_id: string;
  role?: "user" | "assistant";
  sender?: "user" | "assistant";
  content: string;
  bullets?: { text: string; page?: number }[];
  citations?: { page: number; quote: string }[];
  timestamps?: { time: string; text: string }[];
  notFound?: boolean;
  createdAt?: string;
  created_at?: string;
}

interface BackendChatSessionDoc {
  document_id: string;
  title: string;
  source_type?: string;
  source_url?: string | null;
  word_count?: number;
}

interface BackendChatSession {
  id?: string;
  session_id: string;
  document_id?: string | null;
  title: string;
  mode: "pdf" | "youtube";
  docNames?: string[];
  documents?: BackendChatSessionDoc[];
  metadata?: Record<string, unknown>;
  updatedAt?: string;
  updated_at?: string;
  created_at?: string;
  messages?: BackendChatMessage[];
}

export function mapChatMessage(m: BackendChatMessage): ChatMessage {
  return {
    id: m.id || m.message_id,
    role: m.role || m.sender || "assistant",
    content: m.content,
    ...(m.bullets && m.bullets.length ? { bullets: m.bullets } : {}),
    ...(m.citations && m.citations.length ? { citations: m.citations } : {}),
    ...(m.timestamps && m.timestamps.length ? { timestamps: m.timestamps } : {}),
    ...(typeof m.notFound === "boolean" ? { notFound: m.notFound } : {}),
    createdAt: formatRelativeDate(m.createdAt || m.created_at),
  };
}

export function mapPdfChatThread(s: BackendChatSession): PdfChatThread {
  return {
    id: s.id || s.session_id,
    title: s.title,
    docNames: s.docNames || (s.documents || []).map((d) => d.title),
    updatedAt: formatRelativeDate(s.updatedAt || s.updated_at || s.created_at),
    messages: (s.messages || []).map(mapChatMessage),
  };
}

export function mapYoutubeChatThread(s: BackendChatSession): YoutubeChatThread {
  const firstDoc = (s.documents || [])[0];
  const meta = (s.metadata && typeof s.metadata === "object" ? s.metadata : {}) as {
    summary?: string;
    keyPoints?: { time: string; text: string }[];
    summaryLoaded?: boolean;
    wordCount?: number;
    duration?: string;
    language?: string;
    noteId?: string;
    flashcardSetId?: string;
    quizId?: string;
  };
  const docId = firstDoc?.document_id || s.document_id || undefined;
  const videoTitle = firstDoc?.title || s.title;
  const videoUrl = firstDoc?.source_url || "";
  const words = typeof meta.wordCount === "number" && meta.wordCount > 0
    ? meta.wordCount
    : firstDoc?.word_count || 0;

  return {
    id: s.id || s.session_id,
    title: s.title,
    documentId: docId,
    video: {
      id: docId || s.session_id,
      url: videoUrl,
      title: videoTitle,
      duration: meta.duration || "YouTube",
      language: meta.language || "English",
      words,
      summary: meta.summary || "",
      keyPoints: Array.isArray(meta.keyPoints) ? meta.keyPoints : [],
      summaryLoaded: Boolean(meta.summaryLoaded || meta.summary),
    },
    updatedAt: formatRelativeDate(s.updatedAt || s.updated_at || s.created_at),
    messages: (s.messages || []).map(mapChatMessage),
    ...(meta.noteId ? { noteId: meta.noteId } : {}),
    ...(meta.flashcardSetId ? { flashcardSetId: meta.flashcardSetId } : {}),
    ...(meta.quizId ? { quizId: meta.quizId } : {}),
    status: "ready",
  };
}

export async function fetchYoutubeChatSessions(): Promise<ApiResult<YoutubeChatThread[]>> {
  const res = await apiRequest<PagedResponse<BackendChatSession>>("GET", "/api/chat/sessions", {
    query: { mode: "youtube", limit: 100 },
  });
  if (!res.ok) return res;

  const detailed = await Promise.all(
    res.data.data.map(async (item) => {
      const detail = await apiRequest<BackendChatSession>(
        "GET",
        `/api/chat/sessions/${item.session_id}`,
      );
      return detail.ok ? mapYoutubeChatThread(detail.data) : mapYoutubeChatThread(item);
    }),
  );
  return { ok: true, data: detailed };
}

export async function createYoutubeChatSessionApi(params: {
  title?: string;
  document_ids: string[];
}): Promise<ApiResult<YoutubeChatThread>> {
  const res = await apiRequest<BackendChatSession>("POST", "/api/chat/sessions", {
    body: {
      mode: "youtube",
      document_ids: params.document_ids,
      ...(params.title ? { title: params.title } : {}),
    },
  });
  if (!res.ok) return res;
  return { ok: true, data: mapYoutubeChatThread(res.data) };
}

export async function updateChatSessionMetadataApi(
  sessionId: string,
  metadata: Record<string, unknown>,
): Promise<ApiResult<void>> {
  const res = await apiRequest("PATCH", `/api/chat/sessions/${sessionId}`, {
    body: { metadata },
  });
  return res.ok ? { ok: true, data: undefined } : res;
}

export async function sendYoutubeChatMessageApi(
  sessionId: string,
  content: string,
): Promise<ApiResult<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>> {
  const res = await apiRequest<{
    session_id: string;
    user_message: BackendChatMessage;
    message: BackendChatMessage;
  }>("POST", "/api/chat/youtube", {
    body: { session_id: sessionId, content },
    onRateLimited: openLimitModal,
  });
  if (!res.ok) return res;
  return {
    ok: true,
    data: {
      userMessage: mapChatMessage(res.data.user_message),
      assistantMessage: mapChatMessage(res.data.message),
    },
  };
}

export async function generateYoutubeSummaryApi(
  sessionId: string,
): Promise<
  ApiResult<{
    summary: string;
    keyPoints: { time: string; text: string }[];
    wordCount: number;
  }>
> {
  return apiRequest("POST", "/api/chat/youtube/summary", {
    body: { session_id: sessionId },
    onRateLimited: openLimitModal,
  });
}

export async function fetchPdfChatSessions(): Promise<ApiResult<PdfChatThread[]>> {
  const res = await apiRequest<PagedResponse<BackendChatSession>>("GET", "/api/chat/sessions", {
    query: { mode: "pdf", limit: 100 },
  });
  if (!res.ok) return res;

  const detailed = await Promise.all(
    res.data.data.map(async (item) => {
      const detail = await apiRequest<BackendChatSession>(
        "GET",
        `/api/chat/sessions/${item.session_id}`,
      );
      return detail.ok ? mapPdfChatThread(detail.data) : mapPdfChatThread(item);
    }),
  );
  return { ok: true, data: detailed };
}

export async function createPdfChatSessionApi(params: {
  title?: string;
  document_ids: string[];
}): Promise<ApiResult<PdfChatThread>> {
  const res = await apiRequest<BackendChatSession>("POST", "/api/chat/sessions", {
    body: { mode: "pdf", document_ids: params.document_ids, ...(params.title ? { title: params.title } : {}) },
  });
  if (!res.ok) return res;
  return { ok: true, data: mapPdfChatThread(res.data) };
}

export async function renameChatSessionApi(sessionId: string, title: string): Promise<ApiResult<void>> {
  const res = await apiRequest("PATCH", `/api/chat/sessions/${sessionId}`, { body: { title } });
  return res.ok ? { ok: true, data: undefined } : res;
}

export async function deleteChatSessionApi(sessionId: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/chat/sessions/${sessionId}`);
}

export async function sendPdfChatMessageApi(
  sessionId: string,
  content: string,
): Promise<ApiResult<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>> {
  const res = await apiRequest<{
    session_id: string;
    user_message: BackendChatMessage;
    message: BackendChatMessage;
  }>("POST", "/api/chat/pdf", {
    body: { session_id: sessionId, content },
    onRateLimited: openLimitModal,
  });
  if (!res.ok) return res;
  return {
    ok: true,
    data: {
      userMessage: mapChatMessage(res.data.user_message),
      assistantMessage: mapChatMessage(res.data.message),
    },
  };
}

/* ---------------- Notes ---------------- */

interface BackendNote {
  id?: string;
  note_id: string;
  title: string;
  content?: string;
  preview?: string;
  source?: string;
  document_title?: string | null;
  source_type?: string | null;
  style?: NoteStyle;
  sections?: NoteSection[];
  createdAt?: string;
  created_at: string;
}

function parseNoteSections(content: string) {
  const lines = content.split(/\r?\n/);
  const sections: { heading: string; points: string[] }[] = [];
  let current = { heading: "Summary", points: [] as string[] };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      if (current.points.length) sections.push(current);
      current = { heading: line.replace(/^#+\s*/, ""), points: [] };
    } else {
      current.points.push(line.replace(/^[-*•]\s*/, ""));
    }
  }
  if (current.points.length || sections.length === 0) {
    sections.push(current.points.length ? current : { heading: "Notes", points: [content || "Empty note"] });
  }
  return sections;
}

export function mapNote(n: BackendNote): Note {
  return {
    id: n.id || n.note_id,
    title: n.title,
    source: n.source || n.document_title || (n.source_type ? n.source_type.toUpperCase() : "Workspace note"),
    style: n.style || "concise",
    createdAt: formatRelativeDate(n.createdAt || n.created_at),
    sections: Array.isArray(n.sections) && n.sections.length > 0
      ? n.sections
      : parseNoteSections(n.content ?? n.preview ?? ""),
    status: "ready",
  };
}

export async function generateNoteApi(params: {
  title?: string;
  source: "topic" | "text" | "document";
  topic?: string;
  text?: string;
  document_ids?: string[];
  style: NoteStyle;
}): Promise<ApiResult<Note>> {
  const res = await apiRequest<BackendNote>("POST", "/api/notes/generate", {
    body: params,
    onRateLimited: openLimitModal,
  });
  if (!res.ok) return res;
  return { ok: true, data: mapNote(res.data) };
}

export async function fetchNotes(): Promise<ApiResult<Note[]>> {
  const res = await apiRequest<PagedResponse<BackendNote>>("GET", "/api/notes", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;
  const detailed = await Promise.all(
    res.data.data.map(async (item) => {
      const detail = await apiRequest<BackendNote>("GET", `/api/notes/${item.note_id}`);
      return detail.ok ? mapNote(detail.data) : mapNote(item);
    }),
  );
  return { ok: true, data: detailed };
}

export async function createNoteApi(params: { title: string; content: string }): Promise<ApiResult<Note>> {
  const res = await apiRequest<BackendNote>("POST", "/api/notes", { body: params });
  if (!res.ok) return res;
  return { ok: true, data: mapNote(res.data) };
}

export async function updateNoteApi(
  id: string,
  patch: { title?: string; content?: string },
): Promise<ApiResult<Note>> {
  const res = await apiRequest<BackendNote>("PUT", `/api/notes/${id}`, { body: patch });
  if (!res.ok) return res;
  return { ok: true, data: mapNote(res.data) };
}

export async function deleteNoteApi(id: string): Promise<ApiResult<void>> {
  return apiRequest<void>("DELETE", `/api/notes/${id}`);
}

/* ---------------- Payments ---------------- */

interface BackendPayment {
  payment_id: string;
  transaction_ref: string;
  amount: number;
  gateway: string;
  status: "pending" | "success" | "failed";
  plan: string;
  paid_at?: string | null;
  created_at: string;
}

export async function fetchPayments(userName: string): Promise<ApiResult<Payment[]>> {
  const res = await apiRequest<PagedResponse<BackendPayment>>("GET", "/api/payments", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;
  const mapped: Payment[] = res.data.data.map((p) => {
    const gwLower = p.gateway.toLowerCase();
    const gateway: PaymentGateway =
      gwLower === "bkash"
        ? "bkash"
        : gwLower === "nagad"
          ? "nagad"
          : gwLower === "upay"
            ? "upay"
            : gwLower === "rocket"
              ? "rocket"
              : "sslcommerz";
    return {
      id: p.payment_id,
      date: formatRelativeDate(p.paid_at || p.created_at),
      userName,
      plan: p.plan.toLowerCase() === "pro" ? "pro" : "free",
      gateway,
      transactionId: p.transaction_ref,
      amountBdt: Number(p.amount),
      status: p.status === "success" ? "paid" : p.status,
    };
  });
  return { ok: true, data: mapped };
}

/* ---------------- Progress / Dashboard Analytics ---------------- */

export interface BackendProgressResponse {
  range: "week" | "last-week" | "month" | "last-month";
  range_label: string;
  total: number;
  activities_delta: number;
  streak_days: number;
  best_streak_days: number;
  avg_quiz_score: number;
  quiz_score_delta: number;
  weekly_done: number;
  weekly_goal: number;
  per_day: { day: string; count: number }[];
  by_type: { type: string; count: number }[];
  calendar: {
    columns: number;
    cells: { label: string; shortLabel?: string; count: number; level: 0 | 1 | 2 | 3 }[];
  };
}

export async function fetchProgressApi(
  range: "week" | "last-week" | "month" | "last-month",
): Promise<ApiResult<BackendProgressResponse>> {
  return apiRequest<BackendProgressResponse>("GET", "/api/progress", {
    query: { range },
  });
}

interface BackendRecentActivity {
  activity_id: string;
  activity_type: string;
  ref_id?: string | null;
  title?: string | null;
  created_at: string;
}

export async function fetchRecentActivitiesApi(): Promise<ApiResult<Activity[]>> {
  const res = await apiRequest<{ recent_activity?: BackendRecentActivity[] }>(
    "GET",
    "/api/dashboard",
  );
  if (!res.ok) return res;

  const mapped: Activity[] = [];
  for (const row of res.data.recent_activity || []) {
    const type = row.activity_type || "";
    if (type === "login" || type === "register" || type === "plan_upgraded") continue;
    const when = formatRelativeDate(row.created_at);
    const label = row.title ? `“${row.title}”` : "";
    let kind: ActivityKind = "notes";
    let title = "Study activity";

    if (type.startsWith("flashcard")) {
      kind = "flashcards";
      title =
        type === "flashcard_reviewed"
          ? `Reviewed flashcards ${label}`.trim()
          : `Created flashcard set ${label}`.trim();
    } else if (type.startsWith("quiz")) {
      kind = "quiz";
      title =
        type === "quiz_completed"
          ? `Completed quiz ${label}`.trim()
          : `Generated quiz ${label}`.trim();
    } else if (type.startsWith("chat")) {
      kind = "chat";
      title = label ? `Chatted about ${label}` : "Started AI chat";
    } else if (type.startsWith("note")) {
      kind = "notes";
      title = `Saved note ${label}`.trim();
    } else if (type === "document_added") {
      kind = "chat";
      title = label ? `Uploaded ${label}` : "Uploaded a document";
    }

    mapped.push({
      id: row.activity_id,
      kind,
      title,
      detail: when,
      when,
    });
  }
  return { ok: true, data: mapped };
}
