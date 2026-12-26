"use client";

import {
  ActionIcon,
  Box,
  Button,
  EmptyState,
  Group,
  Loader,
  Menu,
  Modal,
  ScrollArea,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useSearchParams } from "next/navigation";
import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandYoutube,
  IconCards,
  IconCheck,
  IconDots,
  IconHelpHexagon,
  IconLink,
  IconNotes,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSend2,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import { useState } from "react";
import { EmptyIllustration } from "@/components/common/EmptyIllustration";
import { useHighlightItem } from "@/hooks/useHighlightItem";
import { hasAuthToken } from "@/lib/api-client";
import { delay, uid } from "@/lib/mock-api";
import {
  addYoutubeDocumentApi,
  createYoutubeChatSessionApi,
  generateFlashcardsApi,
  generateNoteApi,
  generateQuizApi,
  generateYoutubeSummaryApi,
  sendYoutubeChatMessageApi,
  submitQuizAttemptApi,
} from "@/services/workspace.service";
import { consumeAiRequest, refreshUsageFromBackend } from "@/stores/session";
import {
  addPendingYoutubeChat,
  appendYoutubeChatMessage,
  createFlashcardSet,
  createNote,
  createQuiz,
  createYoutubeChat,
  deleteYoutubeChat,
  insertDocument,
  insertFlashcardSet,
  insertNote,
  insertQuiz,
  linkYoutubeArtifact,
  recordQuizAttemptResult,
  renameYoutubeChat,
  replaceYoutubeChat,
  setCardStatus,
  submitQuizAttempt,
  updateYoutubeChatSummary,
  useWorkspace,
} from "@/stores/workspace";
import type { ChatMessage, YoutubeChatThread } from "@/types";
import classes from "./YoutubeChatView.module.css";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractYoutubeId(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (/^[\w-]{11}$/.test(id)) return id;
    }
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    // ignore
  }
  const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return match ? match[1] : null;
}

function parseTimestampSeconds(ts: string | null): number {
  if (!ts) return 0;
  const parts = ts.split(":").map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function YoutubeChatView() {
  const chats = useWorkspace((s) => s.youtubeChats);
  const youtubeDocs = useWorkspace((s) =>
    s.documents.filter((d) => d.type === "youtube" && d.status === "ready"),
  );
  const notes = useWorkspace((s) => s.notes);
  const flashcardSets = useWorkspace((s) => s.flashcardSets);
  const quizzes = useWorkspace((s) => s.quizzes);
  const { isHighlighted } = useHighlightItem();

  const searchParams = useSearchParams();
  // Default: null shows the Inbox List screen (or opens directly when ?chat=<id> is passed)
  const [activeChatId, setActiveChatId] = useState<string | null>(() => searchParams.get("chat"));
  const [searchQuery, setSearchQuery] = useState("");

  // New Chat Modal state
  const [newModalOpened, newModalHandlers] = useDisclosure(false);
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  // Rename Modal state
  const [renameTarget, setRenameTarget] = useState<YoutubeChatThread | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Chat Room state
  const [playing, setPlaying] = useState(false);
  const [activeTimestamp, setActiveTimestamp] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>("ask");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  // Inline Quick Action state
  const [activeTool, setActiveTool] = useState<"notes" | "flashcards" | "quiz" | null>(null);
  const [generatingTool, setGeneratingTool] = useState<"notes" | "flashcards" | "quiz" | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const openChat = (thread: YoutubeChatThread) => {
    setActiveChatId(thread.id);
    setActiveTimestamp(null);
    setPlaying(false);
    setTab("ask");
    setQuestion("");
    setActiveTool(null);
    setGeneratingTool(null);
    setLoadingSummary(false);
    setSubmittingQuiz(false);
    setCardIndex(0);
    setCardFlipped(false);
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const openNewModal = () => {
    setNewTitle("");
    setNewUrl("");
    setSelectedDocId(null);
    newModalHandlers.open();
  };

  const handleCreateChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = newUrl.trim();
    const chosenDoc = selectedDocId ? youtubeDocs.find((d) => d.id === selectedDocId) ?? null : null;
    if (!trimmedUrl && !chosenDoc) return;

    const effectiveUrl = trimmedUrl || chosenDoc?.meta || "";
    const parsedVideoId = extractYoutubeId(effectiveUrl);
    if (!chosenDoc && !parsedVideoId) {
      notifications.show({
        title: "Invalid YouTube URL",
        message: "Please paste a valid YouTube video link (e.g. youtube.com/watch?v=… or youtu.be/…).",
        color: "red",
      });
      return;
    }

    const titleSnapshot = newTitle.trim();
    const displayTitle =
      titleSnapshot || chosenDoc?.name || (parsedVideoId ? `YouTube video ${parsedVideoId}` : "YouTube Chat");

    const tempId = addPendingYoutubeChat({ title: displayTitle, url: effectiveUrl });
    setNewTitle("");
    setNewUrl("");
    setSelectedDocId(null);
    newModalHandlers.close();

    void (async () => {
      if (hasAuthToken()) {
        let docId: string | null =
          chosenDoc && UUID_RE.test(chosenDoc.id) ? chosenDoc.id : null;

        if (!docId && parsedVideoId) {
          const existing = youtubeDocs.find(
            (d) => UUID_RE.test(d.id) && extractYoutubeId(d.meta) === parsedVideoId,
          );
          if (existing) docId = existing.id;
        }

        if (!docId) {
          const docRes = await addYoutubeDocumentApi(effectiveUrl, titleSnapshot || undefined);
          if (!docRes.ok) {
            if (docRes.error.status !== 0) {
              deleteYoutubeChat(tempId);
              notifications.show({
                title: "Could not load YouTube video",
                message: docRes.error.message,
                color: "red",
              });
              return;
            }
          } else {
            insertDocument(docRes.data);
            if (docRes.data.status === "failed") {
              deleteYoutubeChat(tempId);
              notifications.show({
                title: "Transcript unavailable",
                message:
                  docRes.data.error ||
                  "Captions/transcript are disabled or unavailable for this YouTube video.",
                color: "red",
              });
              return;
            }
            docId = docRes.data.id;
          }
        }

        if (docId) {
          const sessionRes = await createYoutubeChatSessionApi({
            title: titleSnapshot || undefined,
            document_ids: [docId],
          });
          if (sessionRes.ok) {
            replaceYoutubeChat(tempId, sessionRes.data);
            notifications.show({
              title: "YouTube chat ready",
              message: `Indexed “${sessionRes.data.title}”. Click to start chatting.`,
              color: "teal",
            });
            return;
          }
          if (sessionRes.error.status !== 0) {
            deleteYoutubeChat(tempId);
            notifications.show({
              title: "Could not create chat",
              message: sessionRes.error.message,
              color: "red",
            });
            return;
          }
        }
      }

      await delay(500);
      deleteYoutubeChat(tempId);
      const created = createYoutubeChat(displayTitle, effectiveUrl);
      notifications.show({
        title: "YouTube chat ready",
        message: `Created “${created.title}”.`,
        color: "teal",
      });
    })();
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    renameYoutubeChat(renameTarget.id, renameValue);
    setRenameTarget(null);
    notifications.show({ title: "Renamed", message: "Chat title updated.", color: "teal" });
  };

  /* ---------------- Inbox List Screen (Default) ---------------- */

  if (!activeChat) {
    const q = searchQuery.trim().toLowerCase();
    const filteredChats = chats.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.video.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );

    return (
      <Stack gap={24}>
        <Group justify="space-between" align="center" gap="md" wrap="wrap">
          <Group gap="sm" align="center">
            <Text fw={600} fz={18} lts="-0.02em">
              Chat with YouTube
            </Text>
            <span className={classes.countBadge}>{chats.length}</span>
          </Group>

          <Group gap="sm" wrap="wrap">
            <TextInput
              w={{ base: "100%", xs: 240 }}
              placeholder="Search chats…"
              leftSection={<IconSearch size={15} />}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.currentTarget.value)}
            />
            <Button
              color="brand"
              leftSection={<IconPlus size={16} />}
              className={classes.newChatPrimary}
              onClick={openNewModal}
            >
              New Chat
            </Button>
          </Group>
        </Group>

        {filteredChats.length === 0 ? (
          chats.length === 0 ? (
            <Stack align="center" gap="sm" py={40}>
              <EmptyIllustration src="/youtube.svg" alt="No YouTube chats" />
              <Text fw={600} fz={16} mt={4}>
                No YouTube chats
              </Text>
              <Button
                mt={6}
                color="brand"
                leftSection={<IconPlus size={15} />}
                onClick={openNewModal}
              >
                New Chat
              </Button>
            </Stack>
          ) : (
            <EmptyState
              py={56}
              icon={<IconBrandYoutube size={28} />}
              variant="light"
              title="No matching chats"
              description="Try a different search term or start a new chat."
            >
              <EmptyState.Actions>
                <Button
                  color="brand"
                  leftSection={<IconPlus size={15} />}
                  onClick={openNewModal}
                >
                  New Chat
                </Button>
              </EmptyState.Actions>
            </EmptyState>
          )
        ) : (
          <Stack gap={10}>
            {filteredChats.map((chat) => {
              const isProcessing = chat.status === "processing";
              const glow = isHighlighted(chat.title, chat.video.title);
              return (
                <div
                  key={chat.id}
                  role={isProcessing ? undefined : "button"}
                  tabIndex={isProcessing ? undefined : 0}
                  className={`${classes.inboxRow}${isProcessing ? ` ${classes.processingRow}` : ""}${glow ? " edunexa-glow" : ""}`}
                  data-highlighted={glow ? "true" : undefined}
                  onClick={() => {
                    if (!isProcessing) openChat(chat);
                  }}
                  onKeyDown={(e) => {
                    if (!isProcessing && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      openChat(chat);
                    }
                  }}
                >
                  <Group gap="md" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
                    <span className={classes.inboxKeycap}>
                      {isProcessing ? (
                        <Loader size={16} color="brand" />
                      ) : (
                        <IconBrandYoutube size={17} stroke={1.75} />
                      )}
                    </span>

                    <div style={{ minWidth: 0 }}>
                      <Text fz={14} fw={600} truncate>
                        {chat.title}
                      </Text>
                      {isProcessing && (
                        <Text fz={12} c="dimmed" ff="monospace">
                          Extracting YouTube transcript…
                        </Text>
                      )}
                    </div>
                  </Group>

                  <Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
                    {isProcessing ? (
                      <span className={classes.processingPill}>
                        <Loader size={11} color="brand" />
                        Processing…
                      </span>
                    ) : (
                      <>
                        <Text fz={12} c="dimmed" ff="monospace" visibleFrom="xs">
                          {chat.updatedAt}
                        </Text>

                        <Menu position="bottom-end" width={150} shadow="md">
                          <Menu.Target>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              size="sm"
                              aria-label="Chat options"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <IconDots size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                            <Menu.Item
                              leftSection={<IconPencil size={14} />}
                              onClick={() => {
                                setRenameTarget(chat);
                                setRenameValue(chat.title);
                              }}
                            >
                              Rename
                            </Menu.Item>
                            <Menu.Item
                              color="red"
                              leftSection={<IconTrash size={14} />}
                              onClick={() => {
                                deleteYoutubeChat(chat.id);
                                notifications.show({
                                  title: "Chat deleted",
                                  message: `Removed “${chat.title}”.`,
                                });
                              }}
                            >
                              Delete
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </>
                    )}
                  </Group>
                </div>
              );
            })}
          </Stack>
        )}

        {/* New Chat Modal */}
        <Modal
          opened={newModalOpened}
          onClose={newModalHandlers.close}
          title="New YouTube Chat"
          size="md"
        >
          <form onSubmit={handleCreateChat}>
            <Stack gap="md">
              {youtubeDocs.length > 0 && (
                <Select
                  label="Select from My Documents (optional)"
                  placeholder="Pick an existing YouTube video…"
                  clearable
                  leftSection={<IconBrandYoutube size={15} />}
                  data={youtubeDocs.map((d) => ({ value: d.id, label: d.name }))}
                  value={selectedDocId}
                  onChange={(val) => {
                    setSelectedDocId(val);
                    if (val) {
                      const doc = youtubeDocs.find((d) => d.id === val);
                      if (doc) {
                        setNewUrl(doc.meta.startsWith("http") ? doc.meta : "");
                        if (!newTitle.trim()) setNewTitle(doc.name);
                      }
                    }
                  }}
                />
              )}

              <TextInput
                label="YouTube URL"
                placeholder="https://www.youtube.com/watch?v=…"
                leftSection={<IconLink size={15} />}
                value={newUrl}
                onChange={(e) => {
                  setNewUrl(e.currentTarget.value);
                  if (selectedDocId) setSelectedDocId(null);
                }}
                required={!selectedDocId}
              />

              <TextInput
                label="Chat title (optional)"
                placeholder="Auto-filled from video title if left blank"
                value={newTitle}
                onChange={(e) => setNewTitle(e.currentTarget.value)}
              />

              <Group justify="flex-end" mt="xs">
                <Button variant="default" onClick={newModalHandlers.close}>
                  Cancel
                </Button>
                <Button type="submit" color="brand" disabled={!newUrl.trim() && !selectedDocId}>
                  Create chat
                </Button>
              </Group>
            </Stack>
          </form>
        </Modal>

        {/* Rename Chat Modal */}
        <Modal
          opened={Boolean(renameTarget)}
          onClose={() => setRenameTarget(null)}
          title="Rename chat"
          size="sm"
        >
          <form onSubmit={handleRenameSubmit}>
            <Stack gap="md">
              <TextInput
                label="Chat title"
                value={renameValue}
                onChange={(e) => setRenameValue(e.currentTarget.value)}
                autoFocus
              />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setRenameTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" color="brand">
                  Save
                </Button>
              </Group>
            </Stack>
          </form>
        </Modal>
      </Stack>
    );
  }

  /* ---------------- Chat Room Screen ---------------- */

  const video = activeChat.video;

  const handleSeek = (time: string) => {
    setActiveTimestamp(time);
    setPlaying(true);
    notifications.show({
      title: `Jumped to ${time}`,
      message: "Playing lecture segment from transcript timestamp.",
      color: "brand",
    });
  };

  const handleLoadSummary = async () => {
    if (loadingSummary || !hasAuthToken() || !UUID_RE.test(activeChat.id)) return;
    setLoadingSummary(true);
    const res = await generateYoutubeSummaryApi(activeChat.id);
    setLoadingSummary(false);
    if (res.ok) {
      updateYoutubeChatSummary(activeChat.id, res.data);
      void refreshUsageFromBackend();
      return;
    }
    if (res.error.status !== 0) {
      notifications.show({
        title: "Could not summarize video",
        message: res.error.message,
        color: "red",
      });
    }
  };

  const handleTabChange = (nextTab: string | null) => {
    setTab(nextTab);
    if (
      (nextTab === "summary" || nextTab === "keypoints") &&
      !video.summaryLoaded &&
      !video.summary &&
      hasAuthToken() &&
      UUID_RE.test(activeChat.id)
    ) {
      void handleLoadSummary();
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    if (!hasAuthToken() && !consumeAiRequest("chat")) return;

    setTab("ask");
    const userMsg: ChatMessage = {
      id: uid("yt"),
      role: "user",
      content: q,
      createdAt: "Just now",
    };
    appendYoutubeChatMessage(activeChat.id, userMsg);
    setQuestion("");
    setAsking(true);

    if (hasAuthToken() && UUID_RE.test(activeChat.id)) {
      const res = await sendYoutubeChatMessageApi(activeChat.id, q);
      setAsking(false);
      if (res.ok) {
        appendYoutubeChatMessage(activeChat.id, res.data.assistantMessage);
        void refreshUsageFromBackend();
        return;
      }
      if (res.error.status !== 0) {
        notifications.show({
          title: "Could not answer question",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    await delay(550);
    appendYoutubeChatMessage(activeChat.id, {
      id: uid("yt"),
      role: "assistant",
      content: `Based on “${video.title}”, sign in and connect the backend to ask live AI questions grounded in this video's transcript.`,
      createdAt: "Just now",
    });
    setAsking(false);
  };

  const linkedNote = activeChat.noteId
    ? notes.find((n) => n.id === activeChat.noteId) ?? null
    : null;
  const linkedFlashcards = activeChat.flashcardSetId
    ? flashcardSets.find((s) => s.id === activeChat.flashcardSetId) ?? null
    : null;
  const linkedQuiz = activeChat.quizId
    ? quizzes.find((q) => q.id === activeChat.quizId) ?? null
    : null;

  const handleQuickAction = async (kind: "notes" | "flashcards" | "quiz") => {
    if (generatingTool) return;
    const docUuid =
      activeChat.documentId && UUID_RE.test(activeChat.documentId) ? activeChat.documentId : null;

    if (kind === "notes") {
      if (linkedNote) {
        setActiveTool("notes");
        return;
      }
      if (!hasAuthToken() && !consumeAiRequest("quizNotes")) return;
      setGeneratingTool("notes");

      if (hasAuthToken()) {
        const res = await generateNoteApi({
          title: video.title,
          source: docUuid ? "document" : "topic",
          topic: video.title,
          ...(docUuid ? { document_ids: [docUuid] } : {}),
          style: "concise",
        });
        if (res.ok) {
          insertNote(res.data);
          linkYoutubeArtifact(activeChat.id, { noteId: res.data.id });
          void refreshUsageFromBackend();
          setGeneratingTool(null);
          setActiveTool("notes");
          notifications.show({
            title: "Magic Notes ready",
            message: "Generated structured notes from this lecture.",
            color: "teal",
          });
          return;
        }
        if (res.error.status !== 0) {
          setGeneratingTool(null);
          notifications.show({
            title: "Could not generate notes",
            message: res.error.message,
            color: "red",
          });
          return;
        }
      }

      await delay(450);
      const created = createNote({
        title: video.title,
        source: "YouTube transcript",
        style: "concise",
      });
      linkYoutubeArtifact(activeChat.id, { noteId: created.id });
      setGeneratingTool(null);
      setActiveTool("notes");
      notifications.show({
        title: "Magic Notes ready",
        message: "Generated structured notes from this lecture.",
        color: "teal",
      });
      return;
    }

    if (kind === "flashcards") {
      if (linkedFlashcards) {
        setActiveTool("flashcards");
        return;
      }
      if (!hasAuthToken() && !consumeAiRequest("flashcards")) return;
      setGeneratingTool("flashcards");

      if (hasAuthToken()) {
        const res = await generateFlashcardsApi({
          title: video.title,
          source: docUuid ? "document" : "topic",
          topic: video.title,
          ...(docUuid ? { document_ids: [docUuid] } : {}),
          difficulty: "medium",
          count: 8,
        });
        if (res.ok) {
          insertFlashcardSet(res.data);
          linkYoutubeArtifact(activeChat.id, { flashcardSetId: res.data.id });
          void refreshUsageFromBackend();
          setCardIndex(0);
          setCardFlipped(false);
          setGeneratingTool(null);
          setActiveTool("flashcards");
          notifications.show({
            title: "Flashcards ready",
            message: `Created ${res.data.cards.length} active-recall cards.`,
            color: "teal",
          });
          return;
        }
        if (res.error.status !== 0) {
          setGeneratingTool(null);
          notifications.show({
            title: "Could not generate flashcards",
            message: res.error.message,
            color: "red",
          });
          return;
        }
      }

      await delay(450);
      const created = createFlashcardSet({
        title: video.title,
        source: "topic",
        sourceName: "from YouTube",
        difficulty: "medium",
        count: 8,
      });
      linkYoutubeArtifact(activeChat.id, { flashcardSetId: created.id });
      setCardIndex(0);
      setCardFlipped(false);
      setGeneratingTool(null);
      setActiveTool("flashcards");
      notifications.show({
        title: "Flashcards ready",
        message: `Created ${created.cards.length} active-recall cards.`,
        color: "teal",
      });
      return;
    }

    if (linkedQuiz) {
      setActiveTool("quiz");
      return;
    }
    if (!hasAuthToken() && !consumeAiRequest("quizNotes")) return;
    setGeneratingTool("quiz");

    if (hasAuthToken()) {
      const res = await generateQuizApi({
        title: video.title,
        source: docUuid ? "document" : "topic",
        topic: video.title,
        ...(docUuid ? { document_ids: [docUuid] } : {}),
        difficulty: "medium",
        count: 5,
      });
      if (res.ok) {
        insertQuiz(res.data);
        linkYoutubeArtifact(activeChat.id, { quizId: res.data.id });
        void refreshUsageFromBackend();
        setQuizAnswers({});
        setQuizSubmitted(false);
        setGeneratingTool(null);
        setActiveTool("quiz");
        notifications.show({
          title: "Practice Quiz ready",
          message: `Generated ${res.data.questions.length} questions from this lecture.`,
          color: "teal",
        });
        return;
      }
      if (res.error.status !== 0) {
        setGeneratingTool(null);
        notifications.show({
          title: "Could not generate quiz",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    await delay(450);
    const created = createQuiz({
      title: video.title,
      source: "YouTube transcript",
      count: 5,
      difficulty: "medium",
    });
    linkYoutubeArtifact(activeChat.id, { quizId: created.id });
    setQuizAnswers({});
    setQuizSubmitted(false);
    setGeneratingTool(null);
    setActiveTool("quiz");
    notifications.show({
      title: "Practice Quiz ready",
      message: `Generated ${created.questions.length} questions from this lecture.`,
      color: "teal",
    });
  };

  const quickActions: {
    key: "notes" | "flashcards" | "quiz";
    title: string;
    subtitle: string;
    created: boolean;
    icon: typeof IconNotes;
  }[] = [
    {
      key: "notes",
      title: "Magic Notes",
      subtitle: linkedNote
        ? activeTool === "notes"
          ? "Viewing notes"
          : "Created · View"
        : "Structured summary",
      created: Boolean(linkedNote),
      icon: IconNotes,
    },
    {
      key: "flashcards",
      title: "Flashcards",
      subtitle: linkedFlashcards
        ? activeTool === "flashcards"
          ? "Studying cards"
          : `${linkedFlashcards.cards.length} cards · View`
        : "8 recall cards",
      created: Boolean(linkedFlashcards),
      icon: IconCards,
    },
    {
      key: "quiz",
      title: "Practice Quiz",
      subtitle: linkedQuiz
        ? activeTool === "quiz"
          ? "Taking quiz"
          : `${linkedQuiz.questions.length} Qs · View`
        : "5-question check",
      created: Boolean(linkedQuiz),
      icon: IconHelpHexagon,
    },
  ];

  return (
    <Stack gap={0}>
      {/* Chat Room Header */}
      <Group justify="space-between" align="center" gap="md" wrap="wrap" className={classes.headerBar}>
        <Group gap="sm" wrap="wrap">
          <UnstyledButton className={classes.backBtn} onClick={() => setActiveChatId(null)}>
            <IconArrowLeft size={14} />
            <span>Back to Inbox</span>
          </UnstyledButton>

          <Text fw={600} fz={15} lts="-0.02em">
            {activeChat.title}
          </Text>
        </Group>
      </Group>

      {/* Split-Pane Media & Study Layout (44% / 56%) */}
      <div className={classes.splitGrid}>
        {/* Left: Video & Quick Actions (44%) */}
        <div className={classes.videoPane}>
          {(() => {
            const ytId = extractYoutubeId(video.url);
            const startSec = parseTimestampSeconds(activeTimestamp);
            if (ytId) {
              const embedSrc = `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&iv_load_policy=3${
                startSec > 0 ? `&start=${startSec}&autoplay=1` : ""
              }`;
              return (
                <div className={classes.playerBox} style={{ cursor: "default" }}>
                  <iframe
                    key={embedSrc}
                    src={embedSrc}
                    title={video.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    style={{ width: "100%", height: "100%", border: 0, display: "block" }}
                  />
                </div>
              );
            }
            return (
              <div
                role="button"
                tabIndex={0}
                aria-label={playing ? "Pause video preview" : "Play video preview"}
                className={classes.playerBox}
                onClick={() => setPlaying((p) => !p)}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    setPlaying((p) => !p);
                  }
                }}
              >
                <div className={classes.playBtn}>
                  {playing ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />}
                </div>
                <span className={classes.durationPill}>
                  {activeTimestamp ? `${activeTimestamp} / ${video.duration}` : video.duration}
                </span>
              </div>
            );
          })()}

          <Text fw={600} fz={15} lts="-0.02em" mt={16}>
            {video.title}
          </Text>

          <Group gap={8} mt={6} wrap="wrap">
            <Group gap={6} wrap="nowrap">
              <Box className={classes.statusDot} />
              <Text fz={12} fw={500}>
                Transcript ready
              </Text>
            </Group>
            {video.words > 0 && (
              <>
                <Text fz={12} c="dimmed">
                  ·
                </Text>
                <Text fz={12} c="dimmed" ff="monospace">
                  {video.language} · {video.words.toLocaleString()} words
                </Text>
              </>
            )}
          </Group>

          <Text fz={11} fw={600} tt="uppercase" lts="0.06em" c="#94A3B8" mt={24} mb={10}>
            Quick actions
          </Text>

          <div className={classes.actionCardsGrid}>
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              const isGenerating = generatingTool === qa.key;
              const isActive = activeTool === qa.key;
              return (
                <UnstyledButton
                  key={qa.key}
                  onClick={() => handleQuickAction(qa.key)}
                  className={classes.actionCard}
                  data-created={qa.created || undefined}
                  data-active={isActive || undefined}
                  disabled={Boolean(generatingTool)}
                >
                  <Group justify="space-between" align="flex-start" wrap="nowrap" w="100%">
                    <span className={classes.actionCardIcon}>
                      <Icon size={17} stroke={1.75} />
                    </span>
                    {isGenerating ? (
                      <Loader size={14} color="brand" />
                    ) : qa.created ? (
                      <span className={classes.createdBadge} aria-label="Created">
                        <IconCheck size={12} stroke={2.4} />
                      </span>
                    ) : (
                      <IconArrowRight size={14} className={classes.actionArrow} />
                    )}
                  </Group>
                  <div className={classes.actionCardBody}>
                    <Text fz={13} fw={600} lh={1.3} className={classes.actionCardTitle}>
                      {qa.title}
                    </Text>
                    <Text
                      fz={11.5}
                      c={qa.created ? (isActive ? "brand" : "teal") : "dimmed"}
                      fw={qa.created ? 500 : 400}
                      lh={1.35}
                      mt={2}
                    >
                      {isGenerating ? "Generating…" : qa.subtitle}
                    </Text>
                  </div>
                </UnstyledButton>
              );
            })}
          </div>
        </div>

        {/* Right: Study Stream OR Inline Generated Tool (56%) */}
        <div className={classes.studyPane}>
          {activeTool === "notes" && linkedNote ? (
            <div className={classes.inlineToolWrap}>
              <Group justify="space-between" align="center" className={classes.inlineToolHeader}>
                <Group gap="xs" wrap="nowrap">
                  <span className={classes.inlineToolIcon}>
                    <IconNotes size={15} stroke={1.8} />
                  </span>
                  <Text fz={14} fw={600} lts="-0.01em">
                    Magic Notes
                  </Text>
                </Group>
                <UnstyledButton className={classes.backBtn} onClick={() => setActiveTool(null)}>
                  <IconArrowLeft size={13} />
                  <span>Back to chat</span>
                </UnstyledButton>
              </Group>

              <ScrollArea.Autosize mah={440} offsetScrollbars mt="md">
                <Stack gap="lg" pr={6}>
                  <div>
                    <Text fz={15} fw={600} lts="-0.02em">
                      {linkedNote.title}
                    </Text>
                    <Text fz={12} c="dimmed" mt={2}>
                      {linkedNote.source} · {linkedNote.createdAt}
                    </Text>
                  </div>
                  {linkedNote.sections.map((sec) => (
                    <div key={sec.heading} className={classes.noteSectionCard}>
                      <Text fz={13.5} fw={600} mb={8}>
                        {sec.heading}
                      </Text>
                      <Stack gap={6}>
                        {sec.points.map((pt) => (
                          <Group key={pt} gap={8} align="flex-start" wrap="nowrap">
                            <span className={classes.noteBullet} />
                            <Text fz={13} lh={1.55}>
                              {pt}
                            </Text>
                          </Group>
                        ))}
                      </Stack>
                    </div>
                  ))}
                </Stack>
              </ScrollArea.Autosize>
            </div>
          ) : activeTool === "flashcards" && linkedFlashcards ? (
            (() => {
              const cards = linkedFlashcards.cards;
              const safeIdx = Math.min(cardIndex, Math.max(0, cards.length - 1));
              const card = cards[safeIdx];
              const knownCount = cards.filter((c) => c.status === "known").length;
              return (
                <div className={classes.inlineToolWrap}>
                  <Group justify="space-between" align="center" className={classes.inlineToolHeader}>
                    <Group gap="xs" wrap="nowrap">
                      <span className={classes.inlineToolIcon}>
                        <IconCards size={15} stroke={1.8} />
                      </span>
                      <Text fz={14} fw={600} lts="-0.01em">
                        Flashcards
                      </Text>
                      <span className={classes.countBadge}>
                        {safeIdx + 1} / {cards.length}
                      </span>
                    </Group>
                    <UnstyledButton className={classes.backBtn} onClick={() => setActiveTool(null)}>
                      <IconArrowLeft size={13} />
                      <span>Back to chat</span>
                    </UnstyledButton>
                  </Group>

                  {card && (
                    <Stack gap="md" mt="md" style={{ flex: 1 }}>
                      <Group justify="space-between">
                        <Text fz={12} ff="monospace" c="dimmed">
                          Known: {knownCount} / {cards.length}
                        </Text>
                        <Text fz={11.5} c="dimmed">
                          Click card to flip
                        </Text>
                      </Group>

                      <UnstyledButton
                        className={classes.inlineFlashcard}
                        onClick={() => setCardFlipped((f) => !f)}
                      >
                        <Text
                          fz={11}
                          fw={600}
                          tt="uppercase"
                          lts="0.08em"
                          ff="monospace"
                          c={cardFlipped ? "teal" : "brand"}
                        >
                          {cardFlipped ? "Answer" : "Question"}
                        </Text>
                        <Text fz={16} fw={600} ta="center" lh={1.45} px="sm">
                          {cardFlipped ? card.answer : card.question}
                        </Text>
                        <Text fz={11.5} c="dimmed">
                          {cardFlipped ? "Click to show question" : "Click to reveal answer"}
                        </Text>
                      </UnstyledButton>

                      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                        <Button
                          variant="default"
                          size="xs"
                          disabled={safeIdx === 0}
                          onClick={() => {
                            setCardIndex((i) => Math.max(0, i - 1));
                            setCardFlipped(false);
                          }}
                        >
                          ← Previous
                        </Button>

                        <Group gap="xs">
                          <Button
                            variant="default"
                            size="xs"
                            onClick={() => {
                              setCardStatus(linkedFlashcards.id, card.id, "review");
                              if (safeIdx < cards.length - 1) {
                                setCardIndex(safeIdx + 1);
                                setCardFlipped(false);
                              }
                            }}
                          >
                            Needs review
                          </Button>
                          <Button
                            color="brand"
                            size="xs"
                            leftSection={<IconCheck size={13} />}
                            onClick={() => {
                              setCardStatus(linkedFlashcards.id, card.id, "known");
                              if (safeIdx < cards.length - 1) {
                                setCardIndex(safeIdx + 1);
                                setCardFlipped(false);
                              }
                            }}
                          >
                            I know this
                          </Button>
                        </Group>

                        <Button
                          variant="default"
                          size="xs"
                          disabled={safeIdx >= cards.length - 1}
                          onClick={() => {
                            setCardIndex((i) => Math.min(cards.length - 1, i + 1));
                            setCardFlipped(false);
                          }}
                        >
                          Next →
                        </Button>
                      </Group>
                    </Stack>
                  )}
                </div>
              );
            })()
          ) : activeTool === "quiz" && linkedQuiz ? (
            (() => {
              const total = linkedQuiz.questions.length;
              const answeredCount = Object.keys(quizAnswers).length;
              const score = linkedQuiz.questions.reduce(
                (acc, q) => acc + (quizAnswers[q.id] === q.correctIndex ? 1 : 0),
                0,
              );
              return (
                <div className={classes.inlineToolWrap}>
                  <Group justify="space-between" align="center" className={classes.inlineToolHeader}>
                    <Group gap="xs" wrap="nowrap">
                      <span className={classes.inlineToolIcon}>
                        <IconHelpHexagon size={15} stroke={1.8} />
                      </span>
                      <Text fz={14} fw={600} lts="-0.01em">
                        Practice Quiz
                      </Text>
                      <span className={classes.countBadge}>
                        {quizSubmitted ? `${score} / ${total}` : `${answeredCount} / ${total}`}
                      </span>
                    </Group>
                    <UnstyledButton className={classes.backBtn} onClick={() => setActiveTool(null)}>
                      <IconArrowLeft size={13} />
                      <span>Back to chat</span>
                    </UnstyledButton>
                  </Group>

                  <ScrollArea.Autosize mah={380} offsetScrollbars mt="md">
                    <Stack gap="md" pr={6}>
                      {linkedQuiz.questions.map((q, idx) => {
                        const chosen = quizAnswers[q.id];
                        return (
                          <div key={q.id} className={classes.quizQuestionCard}>
                            <Text fz={13} fw={600} lh={1.45} mb={10}>
                              {idx + 1}. {q.prompt}
                            </Text>
                            <Stack gap={6}>
                              {q.options.map((opt, optIdx) => {
                                const isSelected = chosen === optIdx;
                                const isCorrect = quizSubmitted && optIdx === q.correctIndex;
                                const isWrong = quizSubmitted && isSelected && optIdx !== q.correctIndex;
                                return (
                                  <UnstyledButton
                                    key={opt}
                                    className={classes.quizOption}
                                    data-selected={isSelected || undefined}
                                    data-correct={isCorrect || undefined}
                                    data-wrong={isWrong || undefined}
                                    disabled={quizSubmitted}
                                    onClick={() =>
                                      setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                    }
                                  >
                                    <span className={classes.quizLetter}>
                                      {String.fromCharCode(65 + optIdx)}
                                    </span>
                                    <Text fz={12.5} lh={1.4}>
                                      {opt}
                                    </Text>
                                  </UnstyledButton>
                                );
                              })}
                            </Stack>
                            {quizSubmitted && (
                              <Text fz={12} c="dimmed" mt={8} lh={1.45}>
                                <Text span fw={600} c="inherit">
                                  Explanation:{" "}
                                </Text>
                                {q.explanation}
                              </Text>
                            )}
                          </div>
                        );
                      })}
                    </Stack>
                  </ScrollArea.Autosize>

                  <Group justify="space-between" align="center" mt="md">
                    {quizSubmitted ? (
                      <>
                        <Text fz={13} fw={600}>
                          Score: {score} / {total} ({Math.round((score / total) * 100)}%)
                        </Text>
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<IconRefresh size={13} />}
                          onClick={() => {
                            setQuizAnswers({});
                            setQuizSubmitted(false);
                          }}
                        >
                          Retake quiz
                        </Button>
                      </>
                    ) : (
                      <>
                        <Text fz={12} c="dimmed">
                          {answeredCount} of {total} answered
                        </Text>
                        <Button
                          color="brand"
                          size="xs"
                          loading={submittingQuiz}
                          disabled={answeredCount < total || submittingQuiz}
                          onClick={async () => {
                            const ordered = linkedQuiz.questions.map(
                              (q) => quizAnswers[q.id] ?? null,
                            );
                            if (hasAuthToken() && UUID_RE.test(linkedQuiz.id)) {
                              setSubmittingQuiz(true);
                              const res = await submitQuizAttemptApi(linkedQuiz.id, ordered);
                              setSubmittingQuiz(false);
                              if (res.ok) {
                                recordQuizAttemptResult(
                                  linkedQuiz.id,
                                  res.data.attempt,
                                  res.data.revealedQuestions,
                                );
                                setQuizSubmitted(true);
                                return;
                              }
                              if (res.error.status !== 0) {
                                notifications.show({
                                  title: "Could not submit quiz",
                                  message: res.error.message,
                                  color: "red",
                                });
                                return;
                              }
                            }
                            submitQuizAttempt(linkedQuiz.id, ordered);
                            setQuizSubmitted(true);
                          }}
                        >
                          Submit answers
                        </Button>
                      </>
                    )}
                  </Group>
                </div>
              );
            })()
          ) : (
            <>
              <Tabs value={tab} onChange={handleTabChange} variant="unstyled">
                <Tabs.List className={classes.tabsList} mb="md">
                  <Tabs.Tab value="ask" className={classes.tabBtn}>
                    Ask a question
                  </Tabs.Tab>
                  <Tabs.Tab value="summary" className={classes.tabBtn}>
                    Summary
                  </Tabs.Tab>
                  <Tabs.Tab value="keypoints" className={classes.tabBtn}>
                    Key points
                  </Tabs.Tab>
                </Tabs.List>

                <Tabs.Panel value="summary">
                  {loadingSummary ? (
                    <Stack align="center" gap="xs" py={40}>
                      <Loader size="sm" color="brand" />
                      <Text fz={13} c="dimmed">
                        Summarizing lecture transcript…
                      </Text>
                    </Stack>
                  ) : video.summary ? (
                    <Stack gap="lg">
                      <Text fz={13.5} lh={1.65}>
                        {video.summary}
                      </Text>

                      {video.keyPoints.length > 0 && (
                        <div>
                          <Text fz={11} fw={600} tt="uppercase" lts="0.06em" c="#94A3B8" mb={8}>
                            Key points
                          </Text>
                          <Stack gap={2}>
                            {video.keyPoints.map((kp, i) => (
                              <div key={`${kp.time}-${i}`} className={classes.keyPointRow}>
                                <UnstyledButton
                                  onClick={() => handleSeek(kp.time)}
                                  className={classes.timestampChip}
                                  data-active={activeTimestamp === kp.time || undefined}
                                >
                                  {kp.time}
                                </UnstyledButton>
                                <Text fz={13.5} lh={1.45}>
                                  {kp.text}
                                </Text>
                              </div>
                            ))}
                          </Stack>
                        </div>
                      )}
                    </Stack>
                  ) : (
                    <Stack align="center" gap="sm" py={36}>
                      <Text fz={13.5} c="dimmed" ta="center">
                        Generate an AI summary and timestamped key points from this video&apos;s transcript.
                      </Text>
                      <Button
                        size="xs"
                        color="brand"
                        leftSection={<IconSparkles size={14} />}
                        onClick={() => void handleLoadSummary()}
                      >
                        Generate summary
                      </Button>
                    </Stack>
                  )}
                </Tabs.Panel>

                <Tabs.Panel value="keypoints">
                  {loadingSummary ? (
                    <Stack align="center" gap="xs" py={40}>
                      <Loader size="sm" color="brand" />
                      <Text fz={13} c="dimmed">
                        Extracting timestamped key points…
                      </Text>
                    </Stack>
                  ) : video.keyPoints.length > 0 ? (
                    <Stack gap={4}>
                      {video.keyPoints.map((kp, i) => (
                        <div key={`${kp.time}-${i}`} className={classes.keyPointRow}>
                          <UnstyledButton
                            onClick={() => handleSeek(kp.time)}
                            className={classes.timestampChip}
                            data-active={activeTimestamp === kp.time || undefined}
                          >
                            {kp.time}
                          </UnstyledButton>
                          <Text fz={13.5} lh={1.45}>
                            {kp.text}
                          </Text>
                        </div>
                      ))}
                    </Stack>
                  ) : (
                    <Stack align="center" gap="sm" py={36}>
                      <Text fz={13.5} c="dimmed" ta="center">
                        Extract key moments with clickable video timestamps.
                      </Text>
                      <Button
                        size="xs"
                        color="brand"
                        leftSection={<IconSparkles size={14} />}
                        onClick={() => void handleLoadSummary()}
                      >
                        Generate key points
                      </Button>
                    </Stack>
                  )}
                </Tabs.Panel>

                <Tabs.Panel value="ask">
                  <ScrollArea.Autosize mah={360} offsetScrollbars>
                    <Stack gap="md" pr={4}>
                      {activeChat.messages.length === 0 && !asking && (
                        <Group align="flex-start" gap="sm" wrap="nowrap">
                          <span className={classes.aiAvatar}>
                            <IconSparkles size={13} stroke={2} />
                          </span>
                          <Text fz={13.5} lh={1.65} c="dimmed">
                            Transcript indexed! Ask anything about “{video.title}” — answers are grounded in the video transcript.
                          </Text>
                        </Group>
                      )}
                      {activeChat.messages.map((m) =>
                        m.role === "user" ? (
                          <Group key={m.id} justify="flex-end">
                            <div className={classes.userBubble}>{m.content}</div>
                          </Group>
                        ) : (
                          <Group key={m.id} align="flex-start" gap="sm" wrap="nowrap">
                            <span className={classes.aiAvatar}>
                              <IconSparkles size={13} stroke={2} />
                            </span>
                            <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
                              <Text fz={13.5} lh={1.65}>
                                {m.content}
                              </Text>
                              {m.timestamps && m.timestamps.length > 0 && (
                                <Group gap={6} wrap="wrap">
                                  {m.timestamps.map((ts, idx) => (
                                    <UnstyledButton
                                      key={`${ts.time}-${idx}`}
                                      onClick={() => handleSeek(ts.time)}
                                      className={classes.timestampChip}
                                      data-active={activeTimestamp === ts.time || undefined}
                                    >
                                      {ts.time} · {ts.text}
                                    </UnstyledButton>
                                  ))}
                                </Group>
                              )}
                            </Stack>
                          </Group>
                        ),
                      )}
                      {asking && (
                        <Group gap="sm" wrap="nowrap">
                          <span className={classes.aiAvatar}>
                            <IconSparkles size={13} stroke={2} />
                          </span>
                          <Loader size="xs" type="dots" />
                        </Group>
                      )}
                    </Stack>
                  </ScrollArea.Autosize>
                </Tabs.Panel>
              </Tabs>

              {/* Floating Command-Style Question Composer */}
              <form onSubmit={handleAsk} className={classes.composer}>
                <TextInput
                  style={{ flex: 1 }}
                  placeholder="Ask anything about this video…"
                  value={question}
                  onChange={(e) => setQuestion(e.currentTarget.value)}
                  classNames={{ input: classes.composerInput }}
                />
                <ActionIcon
                  type="submit"
                  size={32}
                  radius="md"
                  color="brand"
                  variant="filled"
                  loading={asking}
                  aria-label="Ask about video"
                >
                  <IconSend2 size={16} />
                </ActionIcon>
              </form>
            </>
          )}
        </div>
      </div>
    </Stack>
  );
}
