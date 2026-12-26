"use client";

import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Code,
  Divider,
  EmptyState,
  Group,
  Loader,
  Menu,
  Modal,
  Progress,
  ScrollArea,
  SegmentedControl,
  Slider,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { Dropzone, type FileRejection } from "@mantine/dropzone";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconBrandYoutube,
  IconCards,
  IconCheck,
  IconClipboardText,
  IconDots,
  IconFileText,
  IconFiles,
  IconHelpSquareRounded,
  IconInfoCircle,
  IconLink,
  IconMessageCircle,
  IconNotes,
  IconPencil,
  IconPhoto,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
  IconWorld,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { hasAuthToken } from "@/lib/api-client";
import {
  convertFileToPdf,
  getFileExtension,
  isConvertibleToPdf,
  toPdfFileName,
} from "@/lib/convert-to-pdf";
import { setDocumentBlobUrl } from "@/lib/document-blobs";
import { getPlan } from "@/mock/accounts";
import {
  addWebDocumentApi,
  addYoutubeDocumentApi,
  createPdfChatSessionApi,
  createYoutubeChatSessionApi,
  fetchDocuments,
  generateFlashcardsApi,
  generateNoteApi,
  generateQuizApi,
  prepareDocumentApi,
  uploadDocumentApi,
} from "@/services/workspace.service";
import { useSession } from "@/stores/session";
import {
  addDocument,
  createFlashcardSet,
  createNote,
  createPdfChat,
  createQuiz,
  createYoutubeChat,
  insertFlashcardSet,
  insertNote,
  insertPdfChatThread,
  insertQuiz,
  insertYoutubeChatThread,
  removeDocument,
  renameDocument,
  replaceDocument,
  setDocuments,
  updateDocument,
  useWorkspace,
} from "@/stores/workspace";
import type {
  Difficulty,
  DocumentType,
  FlashcardSet,
  Note,
  NoteStyle,
  PdfChatThread,
  Quiz,
  StudyDocument,
  StudyTool,
  YoutubeChatThread,
} from "@/types";
import { DocumentPreviewModal } from "./DocumentPreviewModal";
import classes from "./DocumentsView.module.css";

type FilterValue = "all" | DocumentType;

const toolRoute: Record<StudyTool, { label: string; href: (doc: StudyDocument) => string }> = {
  chat: {
    label: "Chat",
    href: (doc) => (doc.type === "youtube" ? "/chat-youtube" : `/chat-pdf?doc=${doc.id}`),
  },
  cards: { label: "Cards", href: (doc) => `/flashcards?doc=${doc.id}` },
  notes: { label: "Notes", href: (doc) => `/notes?doc=${doc.id}` },
  quiz: { label: "Quiz", href: (doc) => `/quizzes?doc=${doc.id}` },
};

interface ExistingToolItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  isCombined: boolean;
}

function getExistingToolItems(
  doc: StudyDocument,
  tool: StudyTool,
  collections: {
    pdfChats: PdfChatThread[];
    youtubeChats: YoutubeChatThread[];
    flashcardSets: FlashcardSet[];
    notes: Note[];
    quizzes: Quiz[];
  },
): ExistingToolItem[] {
  const docName = normalizeKey(doc.name);
  const docMeta = normalizeKey(doc.meta);
  const items: ExistingToolItem[] = [];

  if (tool === "chat") {
    if (doc.type === "youtube") {
      const docYtId = extractYoutubeId(doc.meta);
      collections.youtubeChats.forEach((chat) => {
        const chatYtId = extractYoutubeId(chat.video.url);
        const matches =
          (Boolean(docYtId) && Boolean(chatYtId) && docYtId === chatYtId) ||
          normalizeKey(chat.video.title) === docName ||
          normalizeKey(chat.title) === docName;
        if (matches) {
          items.push({
            id: chat.id,
            title: chat.title,
            subtitle: `${chat.messages.length} messages · ${chat.updatedAt}`,
            href: `/chat-youtube?chat=${chat.id}`,
            isCombined: false,
          });
        }
      });
    } else {
      collections.pdfChats.forEach((chat) => {
        if (chat.docNames.some((n) => normalizeKey(n) === docName)) {
          const isCombined = chat.docNames.length > 1;
          items.push({
            id: chat.id,
            title: chat.title,
            subtitle: isCombined
              ? `Combined (${chat.docNames.length} docs) · ${chat.updatedAt}`
              : `${chat.messages.length} messages · ${chat.updatedAt}`,
            href: `/chat-pdf?chat=${chat.id}`,
            isCombined,
          });
        }
      });
    }
  }

  if (tool === "cards") {
    collections.flashcardSets.forEach((set) => {
      if (!set.sourceName) return;
      const parts = set.sourceName
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const normParts = parts.map(normalizeKey);
      const matches = normalizeKey(set.sourceName) === docName || normParts.includes(docName);
      if (matches) {
        const isCombined = parts.length > 1;
        items.push({
          id: set.id,
          title: set.title,
          subtitle: isCombined
            ? `${set.cards.length} cards · Combined (${parts.length} docs)`
            : `${set.cards.length} cards · ${set.difficulty}`,
          href: `/flashcards/${set.id}/study`,
          isCombined,
        });
      }
    });
  }

  if (tool === "notes") {
    collections.notes.forEach((note) => {
      const raw = note.source ?? "";
      const parts = raw
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const normParts = parts.map(normalizeKey);
      const normRaw = normalizeKey(raw);
      const matches =
        normRaw === docName ||
        (docMeta !== "" && normRaw === docMeta) ||
        normParts.includes(docName);
      if (matches) {
        const isCombined = parts.length > 1;
        items.push({
          id: note.id,
          title: note.title,
          subtitle: isCombined
            ? `${note.style} · Combined (${parts.length} docs)`
            : `${note.style} · ${note.sections.length} sections`,
          href: `/notes?note=${note.id}`,
          isCombined,
        });
      }
    });
  }

  if (tool === "quiz") {
    collections.quizzes.forEach((quiz) => {
      const raw = quiz.source ?? "";
      const parts = raw
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const normParts = parts.map(normalizeKey);
      const matches = normalizeKey(raw) === docName || normParts.includes(docName);
      if (matches) {
        const isCombined = parts.length > 1;
        items.push({
          id: quiz.id,
          title: quiz.title,
          subtitle: isCombined
            ? `${quiz.questions.length} questions · Combined (${parts.length} docs)`
            : `${quiz.questions.length} questions · ${quiz.difficulty}`,
          href:
            quiz.attempts.length > 0
              ? `/quizzes/${quiz.id}/result`
              : `/quizzes/${quiz.id}/take`,
          isCombined,
        });
      }
    });
  }

  return items;
}

function getExistingToolHref(
  doc: StudyDocument,
  tool: StudyTool,
  collections: {
    pdfChats: PdfChatThread[];
    youtubeChats: YoutubeChatThread[];
    flashcardSets: FlashcardSet[];
    notes: Note[];
    quizzes: Quiz[];
  },
): string {
  const items = getExistingToolItems(doc, tool, collections);
  const singleFirst = items.find((i) => !i.isCombined) ?? items[0];
  return singleFirst ? singleFirst.href : toolRoute[tool].href(doc);
}

const suggestToolMeta: Record<
  StudyTool,
  {
    icon: typeof IconMessageCircle;
    title: (doc: StudyDocument) => string;
    description: (doc: StudyDocument) => string;
  }
> = {
  chat: {
    icon: IconMessageCircle,
    title: (doc) => (doc.type === "youtube" ? "Chat with YouTube" : "Chat with PDF"),
    description: (doc) =>
      doc.type === "youtube"
        ? "Ask questions with clickable video timestamps"
        : "Ask questions with exact page citations",
  },
  cards: {
    icon: IconCards,
    title: () => "Flashcards",
    description: () => "Generate active-recall study cards",
  },
  notes: {
    icon: IconNotes,
    title: () => "Magic Notes",
    description: () => "Create structured revision notes",
  },
  quiz: {
    icon: IconHelpSquareRounded,
    title: () => "Quiz",
    description: () => "Test yourself with practice MCQs",
  },
};

const typeMeta: Record<DocumentType, { icon: typeof IconFileText; label: string }> = {
  pdf: { icon: IconFileText, label: "PDF" },
  image: { icon: IconPhoto, label: "Image" },
  youtube: { icon: IconBrandYoutube, label: "YouTube" },
  web: { icon: IconWorld, label: "Web" },
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(blob);
  });
}

const TOOL_ORDER: StudyTool[] = ["chat", "cards", "notes", "quiz"];

function normalizeKey(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

function extractYoutubeId(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return match ? match[1] : null;
}

function getDocumentUsedTools(
  doc: StudyDocument,
  collections: {
    pdfChats: PdfChatThread[];
    youtubeChats: YoutubeChatThread[];
    flashcardSets: FlashcardSet[];
    notes: Note[];
    quizzes: Quiz[];
  },
): StudyTool[] {
  const used = new Set<StudyTool>(doc.usedIn ?? []);
  const docName = normalizeKey(doc.name);
  const docMeta = normalizeKey(doc.meta);
  const docYtId = doc.type === "youtube" ? extractYoutubeId(doc.meta) : null;

  if (
    collections.pdfChats.some((chat) =>
      chat.docNames.some((n) => normalizeKey(n) === docName),
    )
  ) {
    used.add("chat");
  }

  if (
    doc.type === "youtube" &&
    collections.youtubeChats.some((chat) => {
      const chatYtId = extractYoutubeId(chat.video.url);
      if (docYtId && chatYtId && docYtId === chatYtId) return true;
      return (
        normalizeKey(chat.video.title) === docName ||
        normalizeKey(chat.title) === docName
      );
    })
  ) {
    used.add("chat");
  }

  if (
    collections.flashcardSets.some((set) => {
      if (!set.sourceName) return false;
      const src = normalizeKey(set.sourceName);
      if (src === docName) return true;
      return src
        .split(",")
        .map((part) => part.trim())
        .includes(docName);
    })
  ) {
    used.add("cards");
  }

  if (
    collections.notes.some((note) => {
      const src = normalizeKey(note.source);
      if (!src) return false;
      return src === docName || (docMeta !== "" && src === docMeta);
    })
  ) {
    used.add("notes");
  }

  if (collections.quizzes.some((quiz) => normalizeKey(quiz.source) === docName)) {
    used.add("quiz");
  }

  return TOOL_ORDER.filter((tool) => used.has(tool));
}

export function DocumentsView() {
  const router = useRouter();
  const openRef = useRef<() => void>(null);
  const documents = useWorkspace((s) => s.documents);
  const pdfChats = useWorkspace((s) => s.pdfChats);
  const youtubeChats = useWorkspace((s) => s.youtubeChats);
  const flashcardSets = useWorkspace((s) => s.flashcardSets);
  const notes = useWorkspace((s) => s.notes);
  const quizzes = useWorkspace((s) => s.quizzes);
  const planId = useSession((s) => s.user?.plan ?? "free");
  const plan = getPlan(planId);

  const [filter, setFilter] = useState<FilterValue>("all");
  const [linkUrl, setLinkUrl] = useState("");
  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<StudyDocument | null>(null);

  const [websiteModalOpen, setWebsiteModalOpen] = useState(false);
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedBody, setPastedBody] = useState("");
  const [renameTarget, setRenameTarget] = useState<StudyDocument | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [detailsTarget, setDetailsTarget] = useState<StudyDocument | null>(null);
  const [suggestTarget, setSuggestTarget] = useState<StudyDocument | null>(null);
  const [selectedToolList, setSelectedToolList] = useState<StudyTool | null>(null);
  const [createConfigTool, setCreateConfigTool] = useState<"cards" | "quiz" | "notes" | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickCardCount, setQuickCardCount] = useState(10);
  const [quickQuizCount, setQuickQuizCount] = useState("10");
  const [quickDifficulty, setQuickDifficulty] = useState<Difficulty>("medium");
  const [quickNoteStyle, setQuickNoteStyle] = useState<NoteStyle>("concise");
  const [creatingTools, setCreatingTools] = useState<Record<string, boolean>>({});
  const [visualTick, setVisualTick] = useState(0);

  const hasPreparingDocs = documents.some(
    (d) => d.knowledgeStatus === "processing" || d.knowledgeStatus === "pending",
  );

  useEffect(() => {
    if (!hasPreparingDocs) return;
    const tickTimer = window.setInterval(() => {
      setVisualTick((t) => (t < 15 ? t + 1 : t));
    }, 1200);
    return () => {
      window.clearInterval(tickTimer);
      setVisualTick(0);
    };
  }, [hasPreparingDocs]);

  useEffect(() => {
    if (!hasPreparingDocs || !hasAuthToken()) return;
    let cancelled = false;
    const poll = async () => {
      const res = await fetchDocuments();
      if (!cancelled && res.ok) {
        setDocuments(res.data);
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasPreparingDocs]);

  const handlePrepareRetry = async (doc: StudyDocument) => {
    updateDocument(doc.id, { knowledgeStatus: "processing", knowledgeProgress: 15 });
    if (!hasAuthToken()) return;
    const res = await prepareDocumentApi(doc.id);
    if (!res.ok) {
      updateDocument(doc.id, { knowledgeStatus: "failed", knowledgeProgress: 0 });
      notifications.show({
        title: "Could not restart preparation",
        message: res.error.message,
        color: "red",
      });
      return;
    }
    updateDocument(doc.id, {
      knowledgeStatus: res.data.knowledge_status,
      knowledgeProgress: res.data.knowledge_progress,
    });
  };

  const openCreateConfig = (doc: StudyDocument, tool: "cards" | "quiz" | "notes") => {
    setQuickTitle(doc.name);
    setQuickCardCount(10);
    setQuickQuizCount("10");
    setQuickDifficulty("medium");
    setQuickNoteStyle("concise");
    setCreateConfigTool(tool);
  };

  const handleQuickCreate = async (
    doc: StudyDocument,
    tool: StudyTool,
    opts?: {
      title?: string;
      count?: number;
      difficulty?: Difficulty;
      style?: NoteStyle;
    },
  ) => {
    const key = `${doc.id}:${tool}`;
    if (creatingTools[key]) return;
    setCreatingTools((prev) => ({ ...prev, [key]: true }));
    const resolvedTitle = (opts?.title || doc.name).trim() || doc.name;
    const resolvedDifficulty: Difficulty = opts?.difficulty ?? "medium";
    const resolvedStyle: NoteStyle = opts?.style ?? "concise";

    const markUsed = () => {
      updateDocument(doc.id, {
        usedIn: Array.from(new Set([...(doc.usedIn ?? []), tool])),
      });
    };

    try {
      if (tool === "chat") {
        if (doc.type === "youtube") {
          if (hasAuthToken()) {
            const res = await createYoutubeChatSessionApi({
              title: doc.name,
              document_ids: [doc.id],
            });
            if (res.ok) {
              insertYoutubeChatThread(res.data);
              markUsed();
              notifications.show({
                title: "Chat created",
                message: `YouTube chat ready for “${doc.name}”.`,
                color: "teal",
              });
              return;
            }
            if (res.error.status !== 0) {
              notifications.show({
                title: "Could not create chat",
                message: res.error.message,
                color: "red",
              });
              return;
            }
          }
          createYoutubeChat(doc.name, doc.meta);
          markUsed();
          notifications.show({
            title: "Chat created",
            message: `YouTube chat ready for “${doc.name}”.`,
            color: "teal",
          });
          return;
        }

        if (hasAuthToken()) {
          const res = await createPdfChatSessionApi({
            title: doc.name,
            document_ids: [doc.id],
          });
          if (res.ok) {
            insertPdfChatThread(res.data);
            markUsed();
            notifications.show({
              title: "Chat created",
              message: `PDF chat ready for “${doc.name}”.`,
              color: "teal",
            });
            return;
          }
          if (res.error.status !== 0) {
            notifications.show({
              title: "Could not create chat",
              message: res.error.message,
              color: "red",
            });
            return;
          }
        }
        createPdfChat(doc.name, [doc.name]);
        markUsed();
        notifications.show({
          title: "Chat created",
          message: `PDF chat ready for “${doc.name}”.`,
          color: "teal",
        });
        return;
      }

      if (tool === "cards") {
        const cardCount = opts?.count ?? 10;
        if (hasAuthToken()) {
          const res = await generateFlashcardsApi({
            title: resolvedTitle,
            source: "document",
            document_ids: [doc.id],
            difficulty: resolvedDifficulty,
            count: cardCount,
          });
          if (res.ok) {
            insertFlashcardSet(res.data);
            markUsed();
            notifications.show({
              title: "Flashcards created",
              message: `${res.data.cards.length} cards generated from “${doc.name}”.`,
              color: "teal",
            });
            return;
          }
          if (res.error.status !== 0) {
            notifications.show({
              title: "Could not generate flashcards",
              message: res.error.message,
              color: "red",
            });
            return;
          }
        }
        createFlashcardSet({
          title: resolvedTitle,
          source: "document",
          sourceName: doc.name,
          difficulty: resolvedDifficulty,
          count: cardCount,
        });
        markUsed();
        notifications.show({
          title: "Flashcards created",
          message: `Flashcards generated from “${doc.name}”.`,
          color: "teal",
        });
        return;
      }

      if (tool === "notes") {
        if (hasAuthToken()) {
          const res = await generateNoteApi({
            title: resolvedTitle,
            source: "document",
            document_ids: [doc.id],
            style: resolvedStyle,
          });
          if (res.ok) {
            insertNote(res.data);
            markUsed();
            notifications.show({
              title: "Magic Notes created",
              message: `Notes generated from “${doc.name}”.`,
              color: "teal",
            });
            return;
          }
          if (res.error.status !== 0) {
            notifications.show({
              title: "Could not generate notes",
              message: res.error.message,
              color: "red",
            });
            return;
          }
        }
        createNote({ title: resolvedTitle, source: doc.name, style: resolvedStyle });
        markUsed();
        notifications.show({
          title: "Magic Notes created",
          message: `Notes generated from “${doc.name}”.`,
          color: "teal",
        });
        return;
      }

      if (tool === "quiz") {
        const quizCount = opts?.count ?? 10;
        if (hasAuthToken()) {
          const res = await generateQuizApi({
            title: resolvedTitle,
            source: "document",
            document_ids: [doc.id],
            difficulty: resolvedDifficulty,
            count: quizCount,
          });
          if (res.ok) {
            insertQuiz(res.data);
            markUsed();
            notifications.show({
              title: "Quiz created",
              message: `${res.data.questions.length} questions generated from “${doc.name}”.`,
              color: "teal",
            });
            return;
          }
          if (res.error.status !== 0) {
            notifications.show({
              title: "Could not generate quiz",
              message: res.error.message,
              color: "red",
            });
            return;
          }
        }
        createQuiz({
          title: resolvedTitle,
          source: doc.name,
          difficulty: resolvedDifficulty,
          count: quizCount,
        });
        markUsed();
        notifications.show({
          title: "Quiz created",
          message: `Quiz generated from “${doc.name}”.`,
          color: "teal",
        });
      }
    } finally {
      setCreatingTools((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (!renameTarget || !trimmed) return;
    renameDocument(renameTarget.id, trimmed);
    setRenameTarget(null);
    notifications.show({
      title: "Renamed",
      message: `Document renamed to “${trimmed}”.`,
      color: "teal",
    });
  };

  const filtered = filter === "all" ? documents : documents.filter((d) => d.type === filter);

  const simulateProcessing = (id: string, readyMeta = "Ready") => {
    setTimeout(() => updateDocument(id, { progress: 82 }), 600);
    setTimeout(() => {
      updateDocument(id, { status: "ready", progress: 100, meta: readyMeta });
      notifications.show({
        title: "Material ready",
        message: "Text extracted and indexed for your study tools.",
        color: "teal",
      });
    }, 1400);
  };

  const handleDrop = (files: File[]) => {
    setRejectedMsg(null);
    files.forEach((file) => {
      const isImage = file.type.startsWith("image/");
      const convertible = isConvertibleToPdf(file.name);
      const extUpper = getFileExtension(file.name).toUpperCase();
      const docType: DocumentType = isImage ? "image" : "pdf";
      const mb = Math.max(0.1, file.size / (1024 * 1024));

      if (convertible) {
        const pdfName = toPdfFileName(file.name);
        const tempId = addDocument({
          name: pdfName,
          type: "pdf",
          meta: `Converting ${extUpper} to PDF…`,
          size: `${mb.toFixed(1)} MB`,
          status: "processing",
          progress: 35,
          addedAt: "Just now",
          usableIn: ["chat", "cards", "notes", "quiz"],
        });

        if (hasAuthToken()) {
          const extLower = getFileExtension(file.name);
          const isRealOffice = extLower === "docx" || extLower === "pptx";
          void convertFileToPdf(file).then(async ({ blobUrl, pageCount, sourceExt }) => {
            try {
              updateDocument(tempId, { meta: "Uploading & indexing document…", progress: 70 });
              const uploadBlob = isRealOffice
                ? file
                : await fetch(blobUrl).then((r) => r.blob());
              const base64 = await blobToBase64(uploadBlob);
              const res = await uploadDocumentApi({
                title: pdfName,
                source_type: "pdf",
                storage_url: `local://${encodeURIComponent(pdfName)}`,
                file_size_kb: Math.max(1, Math.round(uploadBlob.size / 1024)),
                file_base64: base64,
                ...(isRealOffice ? { original_format: extLower } : {}),
              });
              if (res.ok) {
                setDocumentBlobUrl(res.data.id, blobUrl);
                replaceDocument(tempId, {
                  ...res.data,
                  meta:
                    res.data.status === "failed"
                      ? res.data.error || "Extraction failed"
                      : isRealOffice
                        ? `${sourceExt} · ${res.data.meta}`
                        : `Converted from ${sourceExt} · ${pageCount} ${pageCount === 1 ? "page" : "pages"}`,
                });
                notifications.show({
                  title: res.data.status === "failed" ? "Extraction failed" : "Converted & indexed",
                  message:
                    res.data.status === "failed"
                      ? res.data.error || `Could not extract text from ${pdfName}.`
                      : `${file.name} was converted to ${pdfName} and indexed for AI tools.`,
                  color: res.data.status === "failed" ? "red" : "teal",
                });
                return;
              }
              if (res.error.status !== 0) {
                removeDocument(tempId);
                setRejectedMsg(res.error.message);
                return;
              }
            } catch {
              // fall back to local store if offline
            }
            setDocumentBlobUrl(tempId, blobUrl);
            updateDocument(tempId, {
              status: "ready",
              progress: 100,
              meta: `Converted from ${sourceExt} · ${pageCount} ${pageCount === 1 ? "page" : "pages"}`,
            });
          });
          return;
        }

        void convertFileToPdf(file).then(({ blobUrl, pageCount, sourceExt }) => {
          setDocumentBlobUrl(tempId, blobUrl);
          setTimeout(() => updateDocument(tempId, { progress: 80 }), 500);
          setTimeout(() => {
            updateDocument(tempId, {
              status: "ready",
              progress: 100,
              meta: `Converted from ${sourceExt} · ${pageCount} ${pageCount === 1 ? "page" : "pages"}`,
            });
            notifications.show({
              title: "Converted to PDF",
              message: `${file.name} was converted to ${pdfName} and is ready.`,
              color: "teal",
            });
          }, 1200);
        });
        return;
      }

      const fileSizeKb = Math.max(1, Math.round(file.size / 1024));
      const objectUrl = URL.createObjectURL(file);
      const tempId = addDocument({
        name: file.name,
        type: docType,
        meta: isImage ? "Uploading image…" : "Extracting pages…",
        size: `${mb.toFixed(1)} MB`,
        status: "processing",
        progress: 38,
        addedAt: "Just now",
        usableIn: isImage ? ["notes"] : ["chat", "cards", "notes", "quiz"],
      });
      setDocumentBlobUrl(tempId, objectUrl);

      if (hasAuthToken()) {
        void (async () => {
          const base64 = docType === "pdf" ? await blobToBase64(file) : undefined;
          const res = await uploadDocumentApi({
            title: file.name,
            source_type: docType,
            storage_url: `local://${encodeURIComponent(file.name)}`,
            file_size_kb: fileSizeKb,
            ...(base64 ? { file_base64: base64 } : {}),
          });
          if (res.ok) {
            setDocumentBlobUrl(res.data.id, objectUrl);
            replaceDocument(tempId, res.data);
            notifications.show({
              title: res.data.status === "failed" ? "Extraction failed" : "Material ready",
              message:
                res.data.status === "failed"
                  ? res.data.error || `Could not extract text from ${res.data.name}.`
                  : `${res.data.name} extracted and indexed for your study tools.`,
              color: res.data.status === "failed" ? "red" : "teal",
            });
            return;
          }
          if (res.error.status !== 0) {
            removeDocument(tempId);
            setRejectedMsg(res.error.message);
            return;
          }
          simulateProcessing(tempId);
        })();
        return;
      }

      simulateProcessing(tempId);
    });
  };

  const handleReject = (rejections: FileRejection[]) => {
    const first = rejections[0];
    if (!first) return;
    setRejectedMsg(
      `${first.file.name} is not supported or exceeds ${plan.maxFileMb} MB. Upload PDF, DOCX, PPTX, TXT, MD, PNG, or JPG up to ${plan.maxFileMb} MB.`,
    );
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = linkUrl.trim();
    if (!url) return;
    setRejectedMsg(null);
    const isYt = /youtube\.com|youtu\.be/i.test(url);

    // Immediately add a processing placeholder and close the modal so the UI never freezes
    const tempId = addDocument({
      name: isYt ? "Loading YouTube video…" : url.replace(/^https?:\/\//, "").slice(0, 48),
      type: isYt ? "youtube" : "web",
      meta: url,
      size: isYt ? "YouTube" : "Web article",
      status: "processing",
      progress: 45,
      addedAt: "Just now",
      usableIn: isYt ? ["chat", "notes"] : ["notes", "cards"],
    });
    setLinkUrl("");
    setWebsiteModalOpen(false);

    if (hasAuthToken()) {
      void (async () => {
        const res = isYt ? await addYoutubeDocumentApi(url) : await addWebDocumentApi(url);
        if (res.ok) {
          replaceDocument(tempId, res.data);
          notifications.show({
            title: res.data.status === "failed" ? "Extraction failed" : "Source indexed",
            message:
              res.data.status === "failed"
                ? res.data.error || `Could not extract text from ${res.data.name}.`
                : `${res.data.name} extracted and ready for AI tools.`,
            color: res.data.status === "failed" ? "red" : "teal",
          });
          return;
        }
        if (res.error.status !== 0) {
          removeDocument(tempId);
          setRejectedMsg(res.error.message);
          notifications.show({
            title: "Could not add link",
            message: res.error.message,
            color: "red",
          });
          return;
        }
        simulateProcessing(tempId, url);
      })();
      return;
    }

    simulateProcessing(tempId, url);
  };

  const handleAddCopiedText = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = pastedBody.trim();
    if (!content) return;
    const title = pastedTitle.trim() || "Copied_Notes";
    const txtFile = new File([content], `${title}.txt`, { type: "text/plain" });
    setPastedTitle("");
    setPastedBody("");
    setTextModalOpen(false);
    handleDrop([txtFile]);
  };

  const handleRetry = (doc: StudyDocument) => {
    updateDocument(doc.id, { status: "processing", progress: 40, error: undefined });
    simulateProcessing(doc.id);
  };

  return (
    <Stack gap={24}>
      {/* Header + Segmented filter */}
      <Group justify="space-between" align="center" gap="md" wrap="wrap">
        <Group gap="sm" align="center">
          <Text fw={600} fz={18} lts="-0.02em">
            My Documents
          </Text>
          <span className={classes.countBadge}>{documents.length}</span>
        </Group>

        <SegmentedControl
          value={filter}
          onChange={(v) => setFilter(v as FilterValue)}
          classNames={{
            root: classes.segmentedRoot,
            indicator: classes.segmentedIndicator,
            label: classes.segmentedLabel,
          }}
          data={[
            { label: "All", value: "all" },
            { label: "PDF", value: "pdf" },
            { label: "Images", value: "image" },
            { label: "YouTube", value: "youtube" },
            { label: "Web", value: "web" },
          ]}
        />
      </Group>

      {rejectedMsg && (
        <Alert
          color="red"
          variant="light"
          icon={<IconAlertTriangle size={18} />}
          title="File not accepted"
          withCloseButton
          onClose={() => setRejectedMsg(null)}
        >
          <Group justify="space-between" gap="sm" wrap="wrap">
            <Text fz="xs">{rejectedMsg}</Text>
            <Code fz="xs">400 / 413</Code>
          </Group>
        </Alert>
      )}

      {/* NotebookLM-style Source Pills + Centered Dropzone */}
      <Stack gap="md">
        <Group justify="center" gap="sm" wrap="wrap">
          <UnstyledButton
            className={classes.sourcePill}
            onClick={() => openRef.current?.()}
          >
            <IconUpload size={16} stroke={1.75} color="#64748B" />
            <span>Upload files</span>
          </UnstyledButton>

          <UnstyledButton
            className={classes.sourcePill}
            onClick={() => setWebsiteModalOpen(true)}
          >
            <IconLink size={15} stroke={1.75} color="#64748B" />
            <IconBrandYoutube size={16} color="#EF4444" />
            <span>Websites</span>
          </UnstyledButton>

          <UnstyledButton
            className={classes.sourcePill}
            onClick={() => setTextModalOpen(true)}
          >
            <IconClipboardText size={16} stroke={1.75} color="#64748B" />
            <span>Copied text</span>
          </UnstyledButton>
        </Group>

        <Dropzone
          openRef={openRef}
          onDrop={handleDrop}
          onReject={handleReject}
          maxSize={plan.maxFileMb * 1024 * 1024}
          accept={{
            "application/pdf": [".pdf"],
            "image/png": [".png"],
            "image/jpeg": [".jpg", ".jpeg"],
            "application/msword": [".doc"],
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
            "application/vnd.ms-powerpoint": [".ppt"],
            "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
            "text/plain": [".txt", ".md"],
            "text/markdown": [".md"],
          }}
          className={classes.dropBox}
        >
          <Stack align="center" gap={8}>
            <IconUpload size={22} stroke={1.6} color="#64748B" />
            <Text fz={13.5} c="dimmed" ta="center" maw={560}>
              Drag &amp; drop your files to upload. Supported file types: pdf, docs, pptx, txt, md,
              images,{" "}
              <Tooltip
                label={`Max ${plan.maxFileMb} MB · DOCX, PPTX, TXT & MD auto-convert to PDF`}
                withArrow
              >
                <Text
                  component="span"
                  fw={600}
                  c="var(--mantine-color-text)"
                  td="underline"
                  style={{ pointerEvents: "all" }}
                >
                  and more.
                </Text>
              </Tooltip>
            </Text>
          </Stack>
        </Dropzone>
      </Stack>

      {/* High-craft Document Table */}
      {filtered.length === 0 ? (
        <EmptyState
          py={52}
          icon={<IconFiles size={28} />}
          variant="light"
          title="No documents yet"
          description="Upload a PDF or paste a YouTube link above."
        />
      ) : (
        <ScrollArea>
          <Table miw={560} highlightOnHover={false}>
            <Table.Thead>
              <Table.Tr className={classes.tableHeadRow}>
                <Table.Th className={classes.th}>Name</Table.Th>
                <Table.Th className={classes.th}>Added</Table.Th>
                <Table.Th className={classes.th} ta="right">
                  Used in
                </Table.Th>
                <Table.Th className={classes.th} w={44} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filtered.map((doc) => {
                const cfg = typeMeta[doc.type];
                const Icon = cfg.icon;
                const isFailed = doc.status === "failed";
                const isProcessing = doc.status === "processing";
                const usedTools =
                  doc.status === "ready"
                    ? getDocumentUsedTools(doc, {
                        pdfChats,
                        youtubeChats,
                        flashcardSets,
                        notes,
                        quizzes,
                      })
                    : [];
                return (
                  <Table.Tr
                    key={doc.id}
                    className={`${classes.docRow}${isProcessing ? ` ${classes.processingRow}` : ""}`}
                    style={{ cursor: isFailed || isProcessing ? "default" : "pointer" }}
                    onClick={() => {
                      if (isFailed || isProcessing) return;
                      setSelectedToolList(null);
                      setCreateConfigTool(null);
                      setSuggestTarget(doc);
                    }}
                  >
                    <Table.Td py={12}>
                      <Group gap="sm" wrap="nowrap" align="center">
                        {isProcessing ? (
                          <span className={classes.fileKeycap}>
                            <Loader size={15} color="brand" />
                          </span>
                        ) : (
                          <Tooltip
                            label={doc.type === "youtube" ? "Watch video" : "Open document"}
                            withArrow
                            openDelay={250}
                          >
                            <UnstyledButton
                              className={classes.fileKeycapBtn}
                              aria-label={
                                doc.type === "youtube"
                                  ? `Watch ${doc.name}`
                                  : `Open ${doc.name}`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isFailed) return;
                                if (doc.type === "youtube") {
                                  setPreviewVideo(doc);
                                } else {
                                  router.push(`/documents/${doc.id}`);
                                }
                              }}
                            >
                              <Icon size={16} stroke={1.75} />
                            </UnstyledButton>
                          </Tooltip>
                        )}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <Group gap={8} wrap="nowrap">
                            <Text fz={13.5} fw={500} truncate maw={380}>
                              {doc.name}
                            </Text>
                            {!isFailed && !isProcessing && doc.knowledgeStatus === "failed" && (
                              <Badge
                                size="xs"
                                variant="light"
                                color="red"
                                radius="sm"
                                style={{ flexShrink: 0 }}
                              >
                                Preparation failed
                              </Badge>
                            )}
                          </Group>
                          {!isFailed &&
                            !isProcessing &&
                            (doc.knowledgeStatus === "processing" ||
                              doc.knowledgeStatus === "pending") && (() => {
                              const baseProgress = doc.knowledgeProgress ?? 15;
                              const displayProgress = Math.min(92, baseProgress + visualTick * 5);
                              return (
                                <div style={{ maxWidth: 260, marginTop: 6 }}>
                                  <Group justify="space-between" mb={3} gap={6}>
                                    <Text fz={11.5} c="dimmed">
                                      Preparing document…
                                    </Text>
                                    <Text fz={11} c="dimmed" ff="monospace">
                                      {displayProgress}%
                                    </Text>
                                  </Group>
                                  <Progress
                                    value={displayProgress}
                                    size={5}
                                    radius="xl"
                                    color="indigo"
                                    animated
                                    striped
                                  />
                                </div>
                              );
                            })()}
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td py={12}>
                      {!isFailed && (
                        <Text fz={12} c="dimmed" ff="monospace">
                          {doc.addedAt}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td py={12} onClick={(e) => e.stopPropagation()}>
                      <Group gap={2} justify="flex-end" wrap="nowrap">
                        {isFailed ? (
                          <UnstyledButton
                            className={classes.retryBtn}
                            onClick={() => handleRetry(doc)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                          >
                            <IconRefresh size={13} stroke={2} />
                            <span>Reload</span>
                          </UnstyledButton>
                        ) : doc.knowledgeStatus === "failed" ? (
                          <UnstyledButton
                            className={classes.retryBtn}
                            onClick={() => void handlePrepareRetry(doc)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                          >
                            <IconRefresh size={13} stroke={2} />
                            <span>Retry</span>
                          </UnstyledButton>
                        ) : (
                          <>
                            {doc.status === "ready" &&
                              (usedTools.length === 0 ? (
                                <Text fz={12} c="dimmed" ff="monospace">
                                  —
                                </Text>
                              ) : (
                                usedTools.map((tool, idx) => {
                                  const t = toolRoute[tool];
                                  const collections = {
                                    pdfChats,
                                    youtubeChats,
                                    flashcardSets,
                                    notes,
                                    quizzes,
                                  };
                                  const matchedItems = getExistingToolItems(doc, tool, collections);
                                  const existingHref = getExistingToolHref(doc, tool, collections);
                                  return (
                                    <Group key={tool} gap={2} wrap="nowrap">
                                      {idx > 0 && (
                                        <Text fz={11} c="dimmed" opacity={0.45}>
                                          ·
                                        </Text>
                                      )}
                                      {matchedItems.length > 1 ? (
                                        <UnstyledButton
                                          className={classes.toolLink}
                                          onClick={() => {
                                            setSuggestTarget(doc);
                                            setSelectedToolList(tool);
                                          }}
                                        >
                                          {t.label} ({matchedItems.length})
                                        </UnstyledButton>
                                      ) : (
                                        <Link href={existingHref} className={classes.toolLink}>
                                          {t.label}
                                        </Link>
                                      )}
                                    </Group>
                                  );
                                })
                              ))}
                            {isProcessing && (
                              <span className={classes.processingPill}>
                                <Loader size={11} color="brand" />
                                <span>Processing…</span>
                              </span>
                            )}
                          </>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td py={12} w={44} onClick={(e) => e.stopPropagation()}>
                      <Group justify="flex-end" wrap="nowrap">
                        <Menu position="bottom-end" width={160} shadow="md">
                          <Menu.Target>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              size="sm"
                              aria-label={`Options for ${doc.name}`}
                            >
                              <IconDots size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item
                              leftSection={<IconInfoCircle size={14} />}
                              onClick={() => setDetailsTarget(doc)}
                            >
                              Details
                            </Menu.Item>
                            <Menu.Item
                              leftSection={<IconPencil size={14} />}
                              onClick={() => {
                                setRenameTarget(doc);
                                setRenameValue(doc.name);
                              }}
                            >
                              Rename
                            </Menu.Item>
                            <Menu.Divider />
                            <Menu.Item
                              color="red"
                              leftSection={<IconTrash size={14} />}
                              onClick={() => {
                                removeDocument(doc.id);
                                if (detailsTarget?.id === doc.id) setDetailsTarget(null);
                                notifications.show({
                                  title: "Removed",
                                  message: `${doc.name} removed.`,
                                });
                              }}
                            >
                              Delete
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      )}

      <DocumentPreviewModal
        doc={previewVideo}
        onClose={() => setPreviewVideo(null)}
      />

      {/* Quick Create / Suggestion Modal */}
      <Modal
        opened={Boolean(suggestTarget)}
        onClose={() => {
          setSuggestTarget(null);
          setSelectedToolList(null);
          setCreateConfigTool(null);
        }}
        title={
          createConfigTool && suggestTarget
            ? `New ${suggestToolMeta[createConfigTool].title(suggestTarget)}`
            : selectedToolList && suggestTarget
              ? suggestToolMeta[selectedToolList].title(suggestTarget)
              : "Create from this document"
        }
        centered
        size="md"
        radius="lg"
      >
        {suggestTarget && (() => {
          const liveDoc = documents.find((d) => d.id === suggestTarget.id) ?? suggestTarget;
          const collections = { pdfChats, youtubeChats, flashcardSets, notes, quizzes };
          const usedForDoc = new Set(getDocumentUsedTools(liveDoc, collections));
          const availableTools: StudyTool[] =
            liveDoc.type === "image" ? ["notes", "cards", "quiz"] : TOOL_ORDER;

          if (createConfigTool) {
            const tool = createConfigTool;
            const handleSubmitConfig = (e: React.FormEvent) => {
              e.preventDefault();
              setCreateConfigTool(null);
              if (tool === "cards") {
                void handleQuickCreate(liveDoc, "cards", {
                  title: quickTitle,
                  count: quickCardCount,
                  difficulty: quickDifficulty,
                });
              } else if (tool === "quiz") {
                void handleQuickCreate(liveDoc, "quiz", {
                  title: quickTitle,
                  count: Number.parseInt(quickQuizCount, 10) || 10,
                  difficulty: quickDifficulty,
                });
              } else {
                void handleQuickCreate(liveDoc, "notes", {
                  title: quickTitle,
                  style: quickNoteStyle,
                });
              }
            };

            return (
              <form onSubmit={handleSubmitConfig}>
                <Stack gap="md">
                  <UnstyledButton
                    type="button"
                    onClick={() => setCreateConfigTool(null)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6, width: "fit-content" }}
                  >
                    <IconArrowLeft size={14} />
                    <Text fz={12.5} fw={500} c="dimmed">
                      Back
                    </Text>
                  </UnstyledButton>

                  <TextInput
                    label={tool === "cards" ? "Topic name" : "Title"}
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.currentTarget.value)}
                    radius="md"
                    required
                  />

                  {tool === "cards" && (
                    <div>
                      <Group justify="space-between" mb={6}>
                        <Text fz={13} fw={500}>
                          Number of cards
                        </Text>
                        <span className={classes.countBadge}>{quickCardCount} cards</span>
                      </Group>
                      <Slider
                        min={5}
                        max={30}
                        step={1}
                        value={quickCardCount}
                        onChange={setQuickCardCount}
                        color="indigo"
                      />
                      <Group justify="space-between" mt={4}>
                        <Text fz={11} c="dimmed" ff="monospace">
                          5
                        </Text>
                        <Text fz={11} c="dimmed" ff="monospace">
                          30
                        </Text>
                      </Group>
                    </div>
                  )}

                  {tool === "quiz" && (
                    <div>
                      <Text fz={13} fw={500} mb={6}>
                        Number of questions
                      </Text>
                      <SegmentedControl
                        fullWidth
                        value={quickQuizCount}
                        onChange={setQuickQuizCount}
                        data={[
                          { label: "5", value: "5" },
                          { label: "10", value: "10" },
                          { label: "15", value: "15" },
                          { label: "20", value: "20" },
                        ]}
                      />
                    </div>
                  )}

                  {(tool === "cards" || tool === "quiz") && (
                    <div>
                      <Text fz={13} fw={500} mb={6}>
                        Difficulty
                      </Text>
                      <SegmentedControl
                        fullWidth
                        value={quickDifficulty}
                        onChange={(v) => setQuickDifficulty(v as Difficulty)}
                        data={[
                          { label: "Easy", value: "easy" },
                          { label: "Medium", value: "medium" },
                          { label: "Hard", value: "hard" },
                        ]}
                      />
                    </div>
                  )}

                  {tool === "notes" && (
                    <div>
                      <Text fz={13} fw={500} mb={6}>
                        Note style
                      </Text>
                      <SegmentedControl
                        fullWidth
                        value={quickNoteStyle}
                        onChange={(v) => setQuickNoteStyle(v as NoteStyle)}
                        data={[
                          { label: "Concise", value: "concise" },
                          { label: "Detailed", value: "detailed" },
                        ]}
                      />
                    </div>
                  )}

                  <Group justify="flex-end" mt="xs">
                    <Button
                      variant="default"
                      radius="md"
                      onClick={() => setCreateConfigTool(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" radius="md" color="indigo">
                      {tool === "cards"
                        ? "Generate flashcards"
                        : tool === "quiz"
                          ? "Generate quiz"
                          : "Generate notes"}
                    </Button>
                  </Group>
                </Stack>
              </form>
            );
          }

          if (selectedToolList) {
            const tool = selectedToolList;
            const items = getExistingToolItems(liveDoc, tool, collections);
            const singleItems = items.filter((i) => !i.isCombined);
            const combinedItems = items.filter((i) => i.isCombined);
            const isCreating = Boolean(creatingTools[`${liveDoc.id}:${tool}`]);

            return (
              <Stack gap="md">
                <Group justify="space-between" align="center" wrap="nowrap">
                  <UnstyledButton
                    onClick={() => setSelectedToolList(null)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    <IconArrowLeft size={14} />
                    <Text fz={12.5} fw={500} c="dimmed">
                      All tools
                    </Text>
                  </UnstyledButton>
                  <Button
                    size="xs"
                    variant="light"
                    radius="md"
                    leftSection={isCreating ? <Loader size={12} /> : <IconPlus size={13} />}
                    disabled={isCreating}
                    onClick={() => {
                      if (tool === "cards" || tool === "quiz" || tool === "notes") {
                        openCreateConfig(liveDoc, tool);
                      } else {
                        void handleQuickCreate(liveDoc, tool);
                      }
                    }}
                  >
                    {isCreating ? "Creating…" : "New"}
                  </Button>
                </Group>

                {singleItems.length > 0 && (
                  <Stack gap={6}>
                    <Group justify="space-between" align="center">
                      <span className={classes.createdSectionLabel}>
                        Single document
                      </span>
                      <Text fz={11} c="dimmed" ff="monospace">
                        {singleItems.length}
                      </Text>
                    </Group>
                    {singleItems.map((item) => (
                      <UnstyledButton
                        key={item.id}
                        className={classes.createdItemRow}
                        onClick={() => {
                          setSuggestTarget(null);
                          setSelectedToolList(null);
                          router.push(item.href);
                        }}
                      >
                        <Text fz={13.5} fw={500} truncate style={{ minWidth: 0 }}>
                          {item.title}
                        </Text>
                        <IconArrowRight size={14} style={{ opacity: 0.45, flexShrink: 0 }} />
                      </UnstyledButton>
                    ))}
                  </Stack>
                )}

                {combinedItems.length > 0 && (
                  <Stack gap={6}>
                    <Group justify="space-between" align="center">
                      <span className={classes.createdSectionLabel}>
                        Combined with other documents
                      </span>
                      <Text fz={11} c="dimmed" ff="monospace">
                        {combinedItems.length}
                      </Text>
                    </Group>
                    {combinedItems.map((item) => (
                      <UnstyledButton
                        key={item.id}
                        className={classes.createdItemRow}
                        onClick={() => {
                          setSuggestTarget(null);
                          setSelectedToolList(null);
                          router.push(item.href);
                        }}
                      >
                        <Text fz={13.5} fw={500} truncate style={{ minWidth: 0 }}>
                          {item.title}
                        </Text>
                        <IconArrowRight size={14} style={{ opacity: 0.45, flexShrink: 0 }} />
                      </UnstyledButton>
                    ))}
                  </Stack>
                )}

                {items.length === 0 && (
                  <Text fz={13} c="dimmed" ta="center" py="md">
                    Nothing created yet. Click New above to generate one.
                  </Text>
                )}
              </Stack>
            );
          }

          return (
            <div className={classes.suggestGrid}>
              {availableTools.map((tool) => {
                const meta = suggestToolMeta[tool];
                const ToolIcon = meta.icon;
                const items = getExistingToolItems(liveDoc, tool, collections);
                const alreadyExists = items.length > 0 || usedForDoc.has(tool);
                const isCreating = Boolean(creatingTools[`${liveDoc.id}:${tool}`]);
                return (
                  <UnstyledButton
                    key={tool}
                    className={classes.suggestCard}
                    disabled={isCreating}
                    onClick={() => {
                      if (items.length > 1 || (items.length === 1 && items[0].isCombined)) {
                        setSelectedToolList(tool);
                        return;
                      }
                      if (items.length === 1) {
                        setSuggestTarget(null);
                        setSelectedToolList(null);
                        router.push(items[0].href);
                        return;
                      }
                      if (alreadyExists) {
                        const existingHref = getExistingToolHref(liveDoc, tool, collections);
                        setSuggestTarget(null);
                        setSelectedToolList(null);
                        router.push(existingHref);
                        return;
                      }
                      if (tool === "cards" || tool === "quiz" || tool === "notes") {
                        openCreateConfig(liveDoc, tool);
                        return;
                      }
                      void handleQuickCreate(liveDoc, tool);
                    }}
                  >
                    <Group justify="space-between" align="center" wrap="nowrap">
                      <span className={classes.suggestIcon}>
                        <ToolIcon size={18} stroke={1.75} />
                      </span>
                      {isCreating ? (
                        <Loader size={15} color="indigo" />
                      ) : alreadyExists ? (
                        <Tooltip
                          label={
                            items.length > 1
                              ? `${items.length} created — click to view list`
                              : "Already created — click to open"
                          }
                          withArrow
                        >
                          <span className={classes.createdTick} aria-label="Already created">
                            <IconCheck size={13} stroke={2.5} />
                            {items.length > 1 && <span>{items.length}</span>}
                          </span>
                        </Tooltip>
                      ) : (
                        <IconArrowRight size={15} style={{ opacity: 0.45, flexShrink: 0 }} />
                      )}
                    </Group>
                    <Text fz={13.5} fw={600}>
                      {isCreating ? "Generating…" : meta.title(liveDoc)}
                    </Text>
                  </UnstyledButton>
                );
              })}
            </div>
          );
        })()}
      </Modal>

      {/* Document Details Modal */}
      <Modal
        opened={Boolean(detailsTarget)}
        onClose={() => setDetailsTarget(null)}
        title="Document details"
        centered
        size="md"
        radius="lg"
      >
        {detailsTarget && (() => {
          const cfg = typeMeta[detailsTarget.type];
          const Icon = cfg.icon;
          const detailsUsedTools =
            detailsTarget.status === "ready"
              ? getDocumentUsedTools(detailsTarget, {
                  pdfChats,
                  youtubeChats,
                  flashcardSets,
                  notes,
                  quizzes,
                })
              : [];
          const statusColor =
            detailsTarget.status === "ready"
              ? "teal"
              : detailsTarget.status === "processing"
                ? "blue"
                : "red";
          return (
            <Stack gap="md">
              <Group gap="sm" wrap="nowrap">
                <span className={classes.fileKeycap}>
                  <Icon size={17} stroke={1.75} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <Text fz={14.5} fw={600} style={{ wordBreak: "break-word" }}>
                    {detailsTarget.name}
                  </Text>
                  <Text fz={12} c="dimmed" style={{ wordBreak: "break-all" }}>
                    {detailsTarget.meta}
                  </Text>
                </div>
              </Group>

              <Divider />

              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Type
                  </Text>
                  <Text fz={12.5} fw={500} ff="monospace">
                    {cfg.label}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Size
                  </Text>
                  <Text fz={12.5} fw={500} ff="monospace">
                    {detailsTarget.size}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Added
                  </Text>
                  <Text fz={12.5} fw={500} ff="monospace">
                    {detailsTarget.addedAt}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Status
                  </Text>
                  <Badge size="sm" variant="light" color={statusColor} tt="capitalize">
                    {detailsTarget.status}
                  </Badge>
                </Group>
                <Group justify="space-between" align="center">
                  <Text fz={12.5} c="dimmed">
                    Used in
                  </Text>
                  {detailsUsedTools.length === 0 ? (
                    <Text fz={12.5} c="dimmed" ff="monospace">
                      Not used yet
                    </Text>
                  ) : (
                    <Group gap={4} wrap="wrap" justify="flex-end">
                      {detailsUsedTools.map((tool, idx) => {
                        const t = toolRoute[tool];
                        return (
                          <Group key={tool} gap={4} wrap="nowrap">
                            {idx > 0 && (
                              <Text fz={11} c="dimmed" opacity={0.45}>
                                ·
                              </Text>
                            )}
                            <Link
                              href={t.href(detailsTarget)}
                              className={classes.toolLink}
                              onClick={() => setDetailsTarget(null)}
                            >
                              {t.label}
                            </Link>
                          </Group>
                        );
                      })}
                    </Group>
                  )}
                </Group>
                {detailsTarget.error && (
                  <Alert color="red" variant="light" icon={<IconAlertTriangle size={15} />}>
                    <Text fz={12.5}>{detailsTarget.error}</Text>
                  </Alert>
                )}
              </Stack>

              <Group justify="flex-end" gap="xs" pt={4}>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<IconPencil size={13} />}
                  onClick={() => {
                    const target = detailsTarget;
                    setDetailsTarget(null);
                    setRenameTarget(target);
                    setRenameValue(target.name);
                  }}
                >
                  Rename
                </Button>
                <Button variant="subtle" color="gray" size="xs" onClick={() => setDetailsTarget(null)}>
                  Close
                </Button>
              </Group>
            </Stack>
          );
        })()}
      </Modal>

      {/* Rename Document Modal */}
      <Modal
        opened={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename document"
        centered
        size="sm"
        radius="lg"
      >
        <form onSubmit={handleRenameSubmit}>
          <Stack gap="md">
            <TextInput
              label="Document name"
              placeholder="Enter a new name"
              value={renameValue}
              onChange={(e) => setRenameValue(e.currentTarget.value)}
              maxLength={200}
              data-autofocus
              required
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" color="brand" size="xs" disabled={!renameValue.trim()}>
                Save
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Websites / YouTube Modal */}
      <Modal
        opened={websiteModalOpen}
        onClose={() => setWebsiteModalOpen(false)}
        title="Add website or YouTube link"
        centered
        size="md"
        radius="lg"
      >
        <form onSubmit={handleAddLink}>
          <Stack gap="md">
            <TextInput
              label="URL"
              placeholder="https://youtube.com/watch?v=... or article link"
              leftSection={<IconLink size={15} />}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.currentTarget.value)}
              data-autofocus
              required
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setWebsiteModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" color="brand" size="xs">
                Add source
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Copied Text Modal (auto-converts to PDF) */}
      <Modal
        opened={textModalOpen}
        onClose={() => setTextModalOpen(false)}
        title="Paste copied text"
        centered
        size="md"
        radius="lg"
      >
        <form onSubmit={handleAddCopiedText}>
          <Stack gap="md">
            <TextInput
              label="Title"
              placeholder="e.g. Lecture 6 Summary"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.currentTarget.value)}
              data-autofocus
            />
            <Textarea
              label="Content"
              placeholder="Paste your notes or study text here — it will be converted to PDF automatically."
              minRows={6}
              value={pastedBody}
              onChange={(e) => setPastedBody(e.currentTarget.value)}
              required
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" size="xs" onClick={() => setTextModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" color="brand" size="xs">
                Convert to PDF &amp; Add
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
