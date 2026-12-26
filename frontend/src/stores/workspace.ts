"use client";

import { DEFAULT_PAYMENT_NUMBERS } from "@/config/payments";
import { hasAuthToken } from "@/lib/api-client";
import { uid } from "@/lib/mock-api";
import { createPersistedStore } from "@/lib/persisted-store";
import { defaultVideo } from "@/mock/ai-and-admin";
import {
  deleteChatSessionApi,
  deleteDocumentApi,
  deleteFlashcardApi,
  deleteFlashcardSetApi,
  deleteNoteApi,
  deleteQuizApi,
  fetchDocuments,
  fetchFlashcardSets,
  fetchNotes,
  fetchPayments,
  fetchPdfChatSessions,
  fetchQuizzes,
  fetchRecentActivitiesApi,
  fetchYoutubeChatSessions,
  renameChatSessionApi,
  renameDocumentApi,
  renameFlashcardSetApi,
  renameQuizApi,
  updateChatSessionMetadataApi,
  updateFlashcardApi,
  updateNoteApi,
} from "@/services/workspace.service";
import type {
  Activity,
  CardStatus,
  ChatMessage,
  Difficulty,
  Flashcard,
  FlashcardSet,
  MobileBankingPlatform,
  Note,
  NoteSection,
  NoteStyle,
  Payment,
  PaymentGateway,
  PaymentNumbers,
  PaymentStatus,
  PdfChatThread,
  PlanId,
  Quiz,
  QuizAttempt,
  StudyDocument,
  VideoInfo,
  YoutubeChatThread,
} from "@/types";

export interface WorkspaceState {
  documents: StudyDocument[];
  flashcardSets: FlashcardSet[];
  notes: Note[];
  quizzes: Quiz[];
  activities: Activity[];
  payments: Payment[];
  paymentNumbers: PaymentNumbers;
  approvedStudentPlan: PlanId;
  pdfChats: PdfChatThread[];
  youtubeChats: YoutubeChatThread[];
}

const initialState: WorkspaceState = {
  documents: [],
  flashcardSets: [],
  notes: [],
  quizzes: [],
  activities: [],
  payments: [],
  paymentNumbers: DEFAULT_PAYMENT_NUMBERS,
  approvedStudentPlan: "free",
  pdfChats: [],
  youtubeChats: [],
};

export const workspaceStore = createPersistedStore<WorkspaceState>(
  "edunexa-workspace-v1",
  initialState,
);

export const useWorkspace = workspaceStore.useStore;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clearWorkspaceState() {
  workspaceStore.set((s) => ({
    ...s,
    documents: [],
    flashcardSets: [],
    notes: [],
    quizzes: [],
    activities: [],
    payments: [],
    pdfChats: [],
    youtubeChats: [],
  }));
}

/** Pulls live workspace collections from the Node/PostgreSQL backend when authenticated. */
export async function hydrateWorkspaceFromBackend(userName = "Student"): Promise<boolean> {
  if (!hasAuthToken()) return false;
  const [docsRes, setsRes, quizzesRes, chatsRes, ytChatsRes, notesRes, paysRes, actsRes] =
    await Promise.all([
      fetchDocuments(),
      fetchFlashcardSets(),
      fetchQuizzes(),
      fetchPdfChatSessions(),
      fetchYoutubeChatSessions(),
      fetchNotes(),
      fetchPayments(userName),
      fetchRecentActivitiesApi(),
    ]);

  if (
    !docsRes.ok &&
    !setsRes.ok &&
    !quizzesRes.ok &&
    !chatsRes.ok &&
    !ytChatsRes.ok &&
    !notesRes.ok &&
    !actsRes.ok
  ) {
    return false;
  }

  workspaceStore.set((s) => {
    const pendingSets = s.flashcardSets.filter((x) => x.status === "processing");
    const pendingQuizzes = s.quizzes.filter((q) => q.status === "processing");
    const pendingNotes = s.notes.filter((n) => n.status === "processing");
    const pendingYtChats = s.youtubeChats.filter((c) => c.status === "processing");
    return {
      ...s,
      ...(docsRes.ok ? { documents: docsRes.data } : {}),
      ...(setsRes.ok ? { flashcardSets: [...pendingSets, ...setsRes.data] } : {}),
      ...(quizzesRes.ok ? { quizzes: [...pendingQuizzes, ...quizzesRes.data] } : {}),
      ...(chatsRes.ok ? { pdfChats: chatsRes.data } : {}),
      ...(ytChatsRes.ok ? { youtubeChats: [...pendingYtChats, ...ytChatsRes.data] } : {}),
      ...(notesRes.ok ? { notes: [...pendingNotes, ...notesRes.data] } : {}),
      ...(paysRes.ok ? { payments: paysRes.data } : {}),
      ...(actsRes.ok ? { activities: actsRes.data } : {}),
    };
  });
  return true;
}

export function insertDocument(doc: StudyDocument) {
  workspaceStore.set((s) => ({
    ...s,
    documents: [doc, ...s.documents.filter((d) => d.id !== doc.id)],
  }));
}

export function setDocuments(docs: StudyDocument[]) {
  workspaceStore.set((s) => {
    const localUploading = s.documents.filter(
      (d) => d.status === "processing" && !UUID_RE.test(d.id),
    );
    return {
      ...s,
      documents: [...localUploading, ...docs],
    };
  });
}

export function insertFlashcardSet(set: FlashcardSet) {
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: [set, ...s.flashcardSets.filter((x) => x.id !== set.id)],
  }));
  logActivity({
    kind: "flashcards",
    title: `Created flashcard set “${set.title}”`,
    detail: `${set.cards.length} cards · just now`,
    when: "just now",
    badge: "New",
  });
}

export function addPendingFlashcardSet(params: {
  title: string;
  source: FlashcardSet["source"];
  sourceName?: string;
  difficulty: Difficulty;
  targetCount: number;
}): string {
  const id = uid("set_pending");
  const pending: FlashcardSet = {
    id,
    title: params.title,
    source: params.source,
    sourceName: params.sourceName,
    difficulty: params.difficulty,
    createdAt: "just now",
    cards: [],
    status: "processing",
    targetCount: params.targetCount,
  };
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: [pending, ...s.flashcardSets],
  }));
  return id;
}

export function replaceFlashcardSet(tempId: string, set: FlashcardSet) {
  const readySet: FlashcardSet = { ...set, status: "ready" };
  workspaceStore.set((s) => {
    const exists = s.flashcardSets.some((x) => x.id === tempId);
    const next = exists
      ? s.flashcardSets
          .filter((x) => x.id === tempId || x.id !== readySet.id)
          .map((x) => (x.id === tempId ? readySet : x))
      : [readySet, ...s.flashcardSets.filter((x) => x.id !== readySet.id)];
    return { ...s, flashcardSets: next };
  });
  logActivity({
    kind: "flashcards",
    title: `Created flashcard set “${readySet.title}”`,
    detail: `${readySet.cards.length} cards · just now`,
    when: "just now",
    badge: "New",
  });
}

export function insertQuiz(quiz: Quiz) {
  workspaceStore.set((s) => ({
    ...s,
    quizzes: [quiz, ...s.quizzes.filter((q) => q.id !== quiz.id)],
  }));
  logActivity({
    kind: "quiz",
    title: `Generated quiz “${quiz.title}”`,
    detail: `${quiz.questions.length} questions · just now`,
    when: "just now",
    badge: "New",
  });
}

export function addPendingQuiz(params: {
  title: string;
  source: string;
  difficulty: Difficulty;
  targetCount: number;
}): string {
  const id = uid("quiz_pending");
  const pending: Quiz = {
    id,
    title: params.title,
    source: params.source,
    difficulty: params.difficulty,
    questions: [],
    attempts: [],
    status: "processing",
    targetCount: params.targetCount,
  };
  workspaceStore.set((s) => ({
    ...s,
    quizzes: [pending, ...s.quizzes],
  }));
  return id;
}

export function replaceQuiz(tempId: string, quiz: Quiz) {
  const readyQuiz: Quiz = { ...quiz, status: "ready" };
  workspaceStore.set((s) => {
    const exists = s.quizzes.some((q) => q.id === tempId);
    const next = exists
      ? s.quizzes
          .filter((q) => q.id === tempId || q.id !== readyQuiz.id)
          .map((q) => (q.id === tempId ? readyQuiz : q))
      : [readyQuiz, ...s.quizzes.filter((q) => q.id !== readyQuiz.id)];
    return { ...s, quizzes: next };
  });
  logActivity({
    kind: "quiz",
    title: `Generated quiz “${readyQuiz.title}”`,
    detail: `${readyQuiz.questions.length} questions · just now`,
    when: "just now",
    badge: "New",
  });
}

export function recordQuizAttemptResult(
  quizId: string,
  attempt: QuizAttempt,
  revealedQuestions?: Map<string, { correctIndex: number; explanation: string }>,
) {
  workspaceStore.set((s) => ({
    ...s,
    quizzes: s.quizzes.map((q) =>
      q.id !== quizId
        ? q
        : {
            ...q,
            questions: revealedQuestions
              ? q.questions.map((qn) => {
                  const rev = revealedQuestions.get(qn.id);
                  return rev
                    ? { ...qn, correctIndex: rev.correctIndex, explanation: rev.explanation }
                    : qn;
                })
              : q.questions,
            attempts: [attempt, ...q.attempts.filter((a) => a.id !== attempt.id)],
          },
    ),
  }));
  const pct = attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0;
  logActivity({
    kind: "quiz",
    title: `Completed quiz · ${attempt.score} / ${attempt.total}`,
    detail: "Just now",
    when: "Just now",
    badge: `${pct}%`,
  });
}

export function insertNote(note: Note) {
  const readyNote: Note = { ...note, status: "ready" };
  workspaceStore.set((s) => ({
    ...s,
    notes: [readyNote, ...s.notes.filter((n) => n.id !== readyNote.id)],
  }));
  logActivity({
    kind: "notes",
    title: `Generated ${readyNote.style} notes “${readyNote.title}”`,
    detail: `From ${readyNote.source} · just now`,
    when: "just now",
    badge: "New",
  });
}

export function addPendingNote(params: {
  title: string;
  source: string;
  style: NoteStyle;
}): string {
  const id = uid("note_pending");
  const pending: Note = {
    id,
    title: params.title,
    source: params.source,
    style: params.style,
    createdAt: "just now",
    sections: [],
    status: "processing",
    targetStyle: params.style,
  };
  workspaceStore.set((s) => ({
    ...s,
    notes: [pending, ...s.notes],
  }));
  return id;
}

export function replaceNote(tempId: string, note: Note) {
  const readyNote: Note = { ...note, status: "ready" };
  workspaceStore.set((s) => {
    const exists = s.notes.some((n) => n.id === tempId);
    const next = exists
      ? s.notes
          .filter((n) => n.id === tempId || n.id !== readyNote.id)
          .map((n) => (n.id === tempId ? readyNote : n))
      : [readyNote, ...s.notes.filter((n) => n.id !== readyNote.id)];
    return { ...s, notes: next };
  });
  logActivity({
    kind: "notes",
    title: `Generated ${readyNote.style} notes “${readyNote.title}”`,
    detail: `From ${readyNote.source} · just now`,
    when: "just now",
    badge: "New",
  });
}

export function insertPdfChatThread(thread: PdfChatThread) {
  workspaceStore.set((s) => ({
    ...s,
    pdfChats: [thread, ...s.pdfChats.filter((c) => c.id !== thread.id)],
  }));
}

/* ---------- Activity helper ---------- */

export function logActivity(entry: Omit<Activity, "id">) {
  workspaceStore.set((s) => ({
    ...s,
    activities: [{ id: uid("act"), ...entry }, ...s.activities.slice(0, 19)],
  }));
}

/* ---------- Documents ---------- */

export function addDocument(doc: Omit<StudyDocument, "id">) {
  const id = uid("doc");
  workspaceStore.set((s) => ({
    ...s,
    documents: [{ id, ...doc }, ...s.documents],
  }));
  return id;
}

export function updateDocument(id: string, patch: Partial<StudyDocument>) {
  workspaceStore.set((s) => ({
    ...s,
    documents: s.documents.map((d) => (d.id === id ? { ...d, ...patch } : d)),
  }));
}

export function replaceDocument(tempId: string, doc: StudyDocument) {
  workspaceStore.set((s) => {
    const exists = s.documents.some((d) => d.id === tempId);
    if (!exists) {
      return {
        ...s,
        documents: [doc, ...s.documents.filter((d) => d.id !== doc.id)],
      };
    }
    return {
      ...s,
      documents: s.documents
        .filter((d) => d.id === tempId || d.id !== doc.id)
        .map((d) => (d.id === tempId ? doc : d)),
    };
  });
}

export function renameDocument(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  workspaceStore.set((s) => ({
    ...s,
    documents: s.documents.map((d) => (d.id === id ? { ...d, name: trimmed } : d)),
  }));
  if (hasAuthToken() && UUID_RE.test(id)) {
    void renameDocumentApi(id, trimmed);
  }
}

export function removeDocument(id: string) {
  workspaceStore.set((s) => ({
    ...s,
    documents: s.documents.filter((d) => d.id !== id),
  }));
  if (hasAuthToken() && UUID_RE.test(id)) {
    void deleteDocumentApi(id);
  }
}

/* ---------- Flashcards ---------- */

export function createFlashcardSet(params: {
  title: string;
  source: FlashcardSet["source"];
  sourceName?: string;
  difficulty: Difficulty;
  count: number;
}): FlashcardSet {
  const questionTemplates = [
    (t: string) => `What is the core definition of ${t}?`,
    (t: string) => `What are the main conditions or rules in ${t}?`,
    (t: string) => `How does ${t} work step by step?`,
    (t: string) => `What are the key trade-offs in ${t}?`,
    (t: string) => `Give a practical example of ${t}.`,
    (t: string) => `What common problem does ${t} solve?`,
    (t: string) => `How do you detect or prevent issues in ${t}?`,
    (t: string) => `Summarize the most important takeaway from ${t}.`,
  ];
  const cards: Flashcard[] = Array.from({ length: params.count }, (_, idx) => ({
    id: uid("card"),
    question: questionTemplates[idx % questionTemplates.length](params.title),
    answer: `Core explanation for ${params.title}: defines the invariant, trade-off, and how it applies in university exam problems.`,
    status: "new",
  }));
  const set: FlashcardSet = {
    id: uid("set"),
    title: params.title,
    source: params.source,
    sourceName: params.sourceName,
    difficulty: params.difficulty,
    createdAt: "just now",
    cards,
  };
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: [set, ...s.flashcardSets],
  }));
  logActivity({
    kind: "flashcards",
    title: `Created flashcard set “${params.title}”`,
    detail: `${params.count} cards · just now`,
    when: "just now",
    badge: "New",
  });
  return set;
}

export function createFlashcardSetFromCards(title: string, cards: Omit<Flashcard, "id">[]): FlashcardSet {
  const set: FlashcardSet = {
    id: uid("set"),
    title,
    source: "topic",
    difficulty: "medium",
    createdAt: "just now",
    cards: cards.map((c) => ({ ...c, id: uid("card") })),
  };
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: [set, ...s.flashcardSets],
  }));
  logActivity({
    kind: "flashcards",
    title: `Created flashcard set “${title}”`,
    detail: `${set.cards.length} cards · just now`,
    when: "just now",
    badge: "New",
  });
  return set;
}

export function setCardStatus(setId: string, cardId: string, status: CardStatus) {
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: s.flashcardSets.map((set) =>
      set.id !== setId
        ? set
        : {
            ...set,
            cards: set.cards.map((c) => (c.id === cardId ? { ...c, status } : c)),
          },
    ),
  }));
  if (hasAuthToken() && UUID_RE.test(cardId)) {
    void updateFlashcardApi(cardId, { status });
  }
}

export function editFlashcard(
  setId: string,
  cardId: string,
  patch: Pick<Flashcard, "question" | "answer">,
) {
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: s.flashcardSets.map((set) =>
      set.id !== setId
        ? set
        : {
            ...set,
            cards: set.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
          },
    ),
  }));
  if (hasAuthToken() && UUID_RE.test(cardId)) {
    void updateFlashcardApi(cardId, patch);
  }
}

export function deleteFlashcard(setId: string, cardId: string) {
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: s.flashcardSets.map((set) =>
      set.id !== setId
        ? set
        : {
            ...set,
            cards: set.cards.filter((c) => c.id !== cardId),
          },
    ),
  }));
  if (hasAuthToken() && UUID_RE.test(cardId)) {
    void deleteFlashcardApi(cardId);
  }
}

export function renameFlashcardSet(setId: string, title: string) {
  const next = title.trim();
  if (!next) return;
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: s.flashcardSets.map((set) => (set.id === setId ? { ...set, title: next } : set)),
  }));
  if (hasAuthToken() && UUID_RE.test(setId)) {
    void renameFlashcardSetApi(setId, next);
  }
}

export function deleteFlashcardSet(setId: string) {
  workspaceStore.set((s) => ({
    ...s,
    flashcardSets: s.flashcardSets.filter((set) => set.id !== setId),
  }));
  if (hasAuthToken() && UUID_RE.test(setId)) {
    void deleteFlashcardSetApi(setId);
  }
}

/* ---------- Notes ---------- */

export function createNote(params: { title: string; source: string; style: NoteStyle }): Note {
  const detailedExtra: NoteSection[] =
    params.style === "detailed"
      ? [
          {
            heading: "3. Worked example & pitfalls",
            points: [
              `Trace ${params.title} step by step on a small 3-row input before generalizing.`,
              "Common exam mistake: forgetting boundary conditions and edge constraints.",
            ],
          },
        ]
      : [];

  const note: Note = {
    id: uid("note"),
    title: params.title,
    source: params.source,
    style: params.style,
    createdAt: "Just now",
    sections: [
      {
        heading: "1. Core idea",
        points: [
          `${params.title} organizes key principles from ${params.source} into clear testable rules.`,
          "Focuses on definitions, invariants, and step-by-step problem solving.",
        ],
      },
      {
        heading: "2. Key takeaways",
        points: [
          "Identify inputs, constraints, and primary dependencies first.",
          "Verify correctness properties before optimizing performance.",
        ],
      },
      ...detailedExtra,
    ],
  };

  workspaceStore.set((s) => ({
    ...s,
    notes: [note, ...s.notes],
  }));
  logActivity({
    kind: "notes",
    title: `Generated ${params.style} notes “${params.title}”`,
    detail: `From ${params.source} · just now`,
    when: "just now",
    badge: "New",
  });
  return note;
}

export function updateNote(id: string, patch: Partial<Pick<Note, "title" | "sections">>) {
  workspaceStore.set((s) => ({
    ...s,
    notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
  }));
  if (hasAuthToken() && UUID_RE.test(id)) {
    const content = patch.sections
      ? patch.sections.map((sec) => `## ${sec.heading}\n${sec.points.map((p) => `- ${p}`).join("\n")}`).join("\n\n")
      : undefined;
    void updateNoteApi(id, { ...(patch.title ? { title: patch.title } : {}), ...(content !== undefined ? { content } : {}) });
  }
}

export function deleteNote(id: string) {
  workspaceStore.set((s) => ({
    ...s,
    notes: s.notes.filter((n) => n.id !== id),
  }));
  if (hasAuthToken() && UUID_RE.test(id)) {
    void deleteNoteApi(id);
  }
}

/* ---------- Quizzes ---------- */

export function createQuiz(params: {
  title: string;
  source: string;
  count: number;
  difficulty: Difficulty;
}): Quiz {
  const templates = [
    {
      stem: `Which statement best characterizes the main purpose of ${params.title}?`,
      options: [
        "Guaranteeing correctness and structured invariants under defined constraints",
        "Eliminating the need for memory or CPU scheduling altogether",
        "Replacing all algorithms with brute-force enumeration",
        "Disabling error checking at compile time",
      ],
      correctIndex: 0,
      explanation: `${params.title} centres on formal invariants and predictable behaviour under system constraints.`,
    },
    {
      stem: `When analysing ${params.title}, which step should be performed first?`,
      options: [
        "Skip directly to micro-optimizations",
        "Identify assumptions, inputs, and dependency relationships",
        "Discard all boundary conditions",
        "Randomize execution order without synchronization",
      ],
      correctIndex: 1,
      explanation: "Establishing inputs and dependencies prevents invalid transformations later.",
    },
    {
      stem: `Which trade-off most commonly appears in ${params.title}?`,
      options: [
        "Screen brightness vs keyboard layout",
        "Font family vs compiler version",
        "Safety / consistency guarantees vs runtime overhead",
        "File extension length vs network cable colour",
      ],
      correctIndex: 2,
      explanation: "Stricter safety or consistency checks typically introduce bounded bookkeeping overhead.",
    },
    {
      stem: `How do you verify a solution involving ${params.title}?`,
      options: [
        "Test against invariants and edge cases, then confirm complexity bounds",
        "Check only a single empty input",
        "Assume the first output is always optimal",
        "Ignore counterexamples",
      ],
      correctIndex: 0,
      explanation: "Checking invariants and boundary cases confirms both soundness and performance.",
    },
    {
      stem: `In an exam problem on ${params.title}, a classic pitfall is:`,
      options: [
        "Writing clear variable names",
        "Overlooking corner cases where preconditions fail to hold",
        "Showing intermediate steps",
        "Checking units and indices",
      ],
      correctIndex: 1,
      explanation: "Most errors happen when applying a theorem or rule whose precondition is violated.",
    },
  ];

  const questions = Array.from({ length: params.count }, (_, idx) => {
    const t = templates[idx % templates.length];
    return {
      id: uid("q"),
      prompt: idx < templates.length ? t.stem : `Q${idx + 1}. ${t.stem}`,
      options: t.options,
      correctIndex: t.correctIndex,
      explanation: t.explanation,
      difficulty: params.difficulty,
    };
  });

  const quiz: Quiz = {
    id: uid("quiz"),
    title: params.title,
    source: params.source,
    difficulty: params.difficulty,
    questions,
    attempts: [],
  };

  workspaceStore.set((s) => ({
    ...s,
    quizzes: [quiz, ...s.quizzes],
  }));
  return quiz;
}

export function submitQuizAttempt(quizId: string, answers: (number | null)[]): QuizAttempt | null {
  const quiz = workspaceStore.get().quizzes.find((q) => q.id === quizId);
  if (!quiz) return null;
  const score = quiz.questions.reduce(
    (acc, q, idx) => (answers[idx] === q.correctIndex ? acc + 1 : acc),
    0,
  );
  const attempt: QuizAttempt = {
    id: uid("att"),
    quizId,
    takenAt: "Today",
    answers,
    score,
    total: quiz.questions.length,
  };
  workspaceStore.set((s) => ({
    ...s,
    quizzes: s.quizzes.map((q) =>
      q.id === quizId ? { ...q, attempts: [attempt, ...q.attempts] } : q,
    ),
  }));
  const pct = Math.round((score / quiz.questions.length) * 100);
  logActivity({
    kind: "quiz",
    title: `Completed quiz “${quiz.title}” · ${score} / ${quiz.questions.length}`,
    detail: "Just now",
    when: "Just now",
    badge: `${pct}%`,
  });
  return attempt;
}

export function renameQuiz(quizId: string, title: string) {
  const next = title.trim();
  if (!next) return;
  workspaceStore.set((s) => ({
    ...s,
    quizzes: s.quizzes.map((q) => (q.id === quizId ? { ...q, title: next } : q)),
  }));
  if (hasAuthToken() && UUID_RE.test(quizId)) {
    void renameQuizApi(quizId, next);
  }
}

export function deleteQuiz(quizId: string) {
  workspaceStore.set((s) => ({
    ...s,
    quizzes: s.quizzes.filter((q) => q.id !== quizId),
  }));
  if (hasAuthToken() && UUID_RE.test(quizId)) {
    void deleteQuizApi(quizId);
  }
}

/* ---------- Payments ---------- */

export function updatePaymentNumber(platform: MobileBankingPlatform, phoneNumber: string) {
  const cleaned = phoneNumber.trim();
  if (!cleaned) return;
  workspaceStore.set((s) => ({
    ...s,
    paymentNumbers: {
      ...DEFAULT_PAYMENT_NUMBERS,
      ...(s.paymentNumbers ?? {}),
      [platform]: cleaned,
    },
  }));
}

export function recordSandboxPayment(
  userName: string,
  gateway: PaymentGateway,
  transactionId?: string,
  status: PaymentStatus = "pending",
): Payment {
  const cleanTrx = transactionId?.trim().toUpperCase();
  const payment: Payment = {
    id: uid("pay"),
    date: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    userName,
    plan: "pro",
    gateway,
    transactionId: cleanTrx || `TXN-${Math.random().toString(16).slice(2, 6).toUpperCase()}`,
    amountBdt: 199,
    status,
    submittedAt: Date.now(),
  };
  workspaceStore.set((s) => ({
    ...s,
    payments: [payment, ...s.payments],
  }));
  return payment;
}

export function approvePayment(paymentId: string) {
  workspaceStore.set((s) => ({
    ...s,
    approvedStudentPlan: "pro",
    payments: s.payments.map((p) => (p.id === paymentId ? { ...p, status: "paid" } : p)),
  }));
}

export function rejectPayment(paymentId: string) {
  workspaceStore.set((s) => ({
    ...s,
    payments: s.payments.map((p) => (p.id === paymentId ? { ...p, status: "failed" } : p)),
  }));
}

export function setApprovedStudentPlan(plan: PlanId) {
  workspaceStore.set((s) => ({
    ...s,
    approvedStudentPlan: plan,
  }));
}

/* ---------- PDF Chat Inbox ---------- */

export function createPdfChat(title: string, docNames: string[]): PdfChatThread {
  const thread: PdfChatThread = {
    id: uid("pchat"),
    title: title.trim() || "Untitled PDF Chat",
    docNames,
    updatedAt: "Just now",
    messages: [],
  };
  workspaceStore.set((s) => ({
    ...s,
    pdfChats: [thread, ...s.pdfChats],
  }));
  return thread;
}

export function renamePdfChat(chatId: string, title: string) {
  const next = title.trim();
  if (!next) return;
  workspaceStore.set((s) => ({
    ...s,
    pdfChats: s.pdfChats.map((c) => (c.id === chatId ? { ...c, title: next } : c)),
  }));
  if (hasAuthToken() && UUID_RE.test(chatId)) {
    void renameChatSessionApi(chatId, next);
  }
}

export function deletePdfChat(chatId: string) {
  workspaceStore.set((s) => ({
    ...s,
    pdfChats: s.pdfChats.filter((c) => c.id !== chatId),
  }));
  if (hasAuthToken() && UUID_RE.test(chatId)) {
    void deleteChatSessionApi(chatId);
  }
}

export function appendPdfChatMessage(chatId: string, message: ChatMessage) {
  workspaceStore.set((s) => ({
    ...s,
    pdfChats: s.pdfChats.map((c) =>
      c.id === chatId
        ? { ...c, updatedAt: message.createdAt, messages: [...c.messages, message] }
        : c,
    ),
  }));
}

/* ---------- YouTube Chat Inbox ---------- */

export function createYoutubeChat(title: string, videoUrl: string): YoutubeChatThread {
  const cleanUrl = videoUrl.trim() || defaultVideo.url;
  const isDefault =
    cleanUrl.includes("dQw4") || cleanUrl.toLowerCase().includes("deadlock");
  const video: VideoInfo = isDefault
    ? defaultVideo
    : {
        ...defaultVideo,
        id: uid("vid"),
        url: cleanUrl,
        title: title.trim() || "University CS Lecture – Transcript Indexed",
        duration: "18:45",
        words: 3120,
      };
  const thread: YoutubeChatThread = {
    id: uid("ychat"),
    title: title.trim() || video.title,
    video,
    updatedAt: "Just now",
    messages: [
      {
        id: uid("yt"),
        role: "assistant",
        content:
          "Transcript indexed! Ask anything about this lecture — every answer references the video timestamp.",
        createdAt: "Just now",
      },
    ],
  };
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: [thread, ...s.youtubeChats],
  }));
  return thread;
}

export function insertYoutubeChatThread(thread: YoutubeChatThread) {
  const ready: YoutubeChatThread = { ...thread, status: "ready" };
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: [ready, ...s.youtubeChats.filter((c) => c.id !== ready.id)],
  }));
}

export function addPendingYoutubeChat(params: { title: string; url: string }): string {
  const id = uid("ychat_pending");
  const pending: YoutubeChatThread = {
    id,
    title: params.title || "Loading YouTube video…",
    video: {
      id,
      url: params.url,
      title: params.title || "Loading YouTube video…",
      duration: "YouTube",
      language: "English",
      words: 0,
      summary: "",
      keyPoints: [],
      summaryLoaded: false,
    },
    updatedAt: "Just now",
    messages: [],
    status: "processing",
  };
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: [pending, ...s.youtubeChats],
  }));
  return id;
}

export function replaceYoutubeChat(tempId: string, thread: YoutubeChatThread) {
  const ready: YoutubeChatThread = { ...thread, status: "ready" };
  workspaceStore.set((s) => {
    const exists = s.youtubeChats.some((c) => c.id === tempId);
    const next = exists
      ? s.youtubeChats
          .filter((c) => c.id === tempId || c.id !== ready.id)
          .map((c) => (c.id === tempId ? ready : c))
      : [ready, ...s.youtubeChats.filter((c) => c.id !== ready.id)];
    return { ...s, youtubeChats: next };
  });
}

export function renameYoutubeChat(chatId: string, title: string) {
  const next = title.trim();
  if (!next) return;
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.map((c) => (c.id === chatId ? { ...c, title: next } : c)),
  }));
  if (hasAuthToken() && UUID_RE.test(chatId)) {
    void renameChatSessionApi(chatId, next);
  }
}

export function deleteYoutubeChat(chatId: string) {
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.filter((c) => c.id !== chatId),
  }));
  if (hasAuthToken() && UUID_RE.test(chatId)) {
    void deleteChatSessionApi(chatId);
  }
}

export function updateYoutubeChatVideo(chatId: string, video: VideoInfo) {
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.map((c) => (c.id === chatId ? { ...c, video } : c)),
  }));
}

export function updateYoutubeChatSummary(
  chatId: string,
  patch: { summary: string; keyPoints: { time: string; text: string }[]; wordCount?: number },
) {
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.map((c) =>
      c.id === chatId
        ? {
            ...c,
            video: {
              ...c.video,
              summary: patch.summary,
              keyPoints: patch.keyPoints,
              words: patch.wordCount && patch.wordCount > 0 ? patch.wordCount : c.video.words,
              summaryLoaded: true,
            },
          }
        : c,
    ),
  }));
}

export function appendYoutubeChatMessage(chatId: string, message: ChatMessage) {
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.map((c) =>
      c.id === chatId
        ? { ...c, updatedAt: message.createdAt, messages: [...c.messages, message] }
        : c,
    ),
  }));
}

export function linkYoutubeArtifact(
  chatId: string,
  patch: Partial<Pick<YoutubeChatThread, "noteId" | "flashcardSetId" | "quizId">>,
) {
  workspaceStore.set((s) => ({
    ...s,
    youtubeChats: s.youtubeChats.map((c) => (c.id === chatId ? { ...c, ...patch } : c)),
  }));
  if (hasAuthToken() && UUID_RE.test(chatId)) {
    void updateChatSessionMetadataApi(chatId, patch);
  }
}
