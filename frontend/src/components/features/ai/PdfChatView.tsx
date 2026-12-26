"use client";

import {
  ActionIcon,
  Box,
  Button,
  Drawer,
  EmptyState,
  Group,
  List,
  Loader,
  Menu,
  Modal,
  MultiSelect,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useSearchParams } from "next/navigation";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBook,
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconFileText,
  IconMessageCircle,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSend2,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { EmptyIllustration } from "@/components/common/EmptyIllustration";
import { FormattedChatText } from "@/components/common/FormattedChatText";
import { useHighlightItem } from "@/hooks/useHighlightItem";
import { hasAuthToken } from "@/lib/api-client";
import { delay, uid } from "@/lib/mock-api";
import { pdfPagesByDoc, type PdfSourcePage } from "@/mock/ai-and-admin";
import {
  createPdfChatSessionApi,
  fetchDocumentPagesApi,
  sendPdfChatMessageApi,
  type BackendDocumentPagesResponse,
} from "@/services/workspace.service";
import { consumeAiRequest, refreshUsageFromBackend } from "@/stores/session";
import {
  appendPdfChatMessage,
  createPdfChat,
  deletePdfChat,
  insertPdfChatThread,
  logActivity,
  renamePdfChat,
  useWorkspace,
} from "@/stores/workspace";
import type { ChatMessage, PdfChatThread } from "@/types";
import classes from "./PdfChatView.module.css";

const fallbackPage: PdfSourcePage = {
  page: 12,
  totalPages: 32,
  heading: "2.1 Extracted Slide Content",
  leadBeforeHighlight: "Key definitions extracted from ",
  highlighted: "your uploaded lecture slides",
  leadAfterHighlight: ":",
  items: [
    "1. Primary invariant and formal definition from section 2.",
    "2. Step-by-step condition check used in worked examples.",
    "3. Summary comparison table from the concluding slide.",
  ],
};

export function PdfChatView() {
  const chats = useWorkspace((s) => s.pdfChats);
  const { isHighlighted } = useHighlightItem();
  const allPdfs = useWorkspace((s) => s.documents.filter((d) => d.type === "pdf"));
  const availablePdfNames =
    allPdfs.length > 0
      ? allPdfs.map((d) => d.name)
      : ["OS_Lecture_05_Deadlocks.pdf", "DBMS_Normalization_Slides.pdf"];

  const searchParams = useSearchParams();
  // Default: null shows the Messenger-style Inbox List screen (or opens directly when ?chat=<id> is passed)
  const [activeChatId, setActiveChatId] = useState<string | null>(() => searchParams.get("chat"));
  const [searchQuery, setSearchQuery] = useState("");

  // New Chat Modal state
  const [newModalOpened, newModalHandlers] = useDisclosure(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDocs, setNewDocs] = useState<string[]>([]);

  // Rename Modal state
  const [renameTarget, setRenameTarget] = useState<PdfChatThread | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Chat Room state
  const [selectedDocName, setSelectedDocName] = useState<string>(availablePdfNames[0]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activePage, setActivePage] = useState<number>(1);
  const [realPagesByDocId, setRealPagesByDocId] = useState<
    Record<string, BackendDocumentPagesResponse>
  >({});
  const [loadingPagesForDocId, setLoadingPagesForDocId] = useState<string | null>(null);
  const [drawerOpened, drawerHandlers] = useDisclosure(false);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const activeDocName = activeChat
    ? activeChat.docNames.includes(selectedDocName)
      ? selectedDocName
      : (activeChat.docNames[0] ?? availablePdfNames[0])
    : null;

  const matchedDoc = activeDocName
    ? allPdfs.find((d) => d.name.trim().toLowerCase() === activeDocName.trim().toLowerCase()) ??
      null
    : null;

  useEffect(() => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchedDoc || !hasAuthToken() || !uuidRe.test(matchedDoc.id)) return;
    if (realPagesByDocId[matchedDoc.id]) return;

    let cancelled = false;
    void fetchDocumentPagesApi(matchedDoc.id).then((res) => {
      if (cancelled) return;
      setLoadingPagesForDocId((cur) => (cur === matchedDoc.id ? null : cur));
      if (res.ok) {
        setRealPagesByDocId((prev) => ({ ...prev, [matchedDoc.id]: res.data }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [matchedDoc, realPagesByDocId]);

  const openChat = (thread: PdfChatThread) => {
    setActiveChatId(thread.id);
    setSelectedDocName(thread.docNames[0] ?? availablePdfNames[0]);
    setActivePage(1);
    setInput("");
  };

  const handleCreateChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newDocs.length === 0) return;
    const title =
      newTitle.trim() ||
      newDocs[0].replace(/\.[^.]+$/, "").replace(/_/g, " ");

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const matchedDocIds = newDocs
      .map((name) => allPdfs.find((d) => d.name === name)?.id)
      .filter((id): id is string => Boolean(id && uuidRe.test(id)));

    if (hasAuthToken() && matchedDocIds.length > 0) {
      const res = await createPdfChatSessionApi({ title, document_ids: matchedDocIds });
      if (res.ok) {
        insertPdfChatThread(res.data);
        setNewTitle("");
        setNewDocs([]);
        newModalHandlers.close();
        openChat(res.data);
        notifications.show({
          title: "Chat created",
          message: `Opened “${res.data.title}”.`,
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

    const created = createPdfChat(title, newDocs);
    setNewTitle("");
    setNewDocs([]);
    newModalHandlers.close();
    openChat(created);
    notifications.show({
      title: "Chat created",
      message: `Opened “${created.title}”.`,
      color: "teal",
    });
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    renamePdfChat(renameTarget.id, renameValue);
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
        c.docNames.some((d) => d.toLowerCase().includes(q)) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );

    return (
      <Stack gap={24}>
        <Group justify="space-between" align="center" gap="md" wrap="wrap">
          <Group gap="sm" align="center">
            <Text fw={600} fz={18} lts="-0.02em">
              Chat with PDF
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
              onClick={() => {
                setNewTitle("");
                setNewDocs([]);
                newModalHandlers.open();
              }}
            >
              New Chat
            </Button>
          </Group>
        </Group>

        {filteredChats.length === 0 ? (
          chats.length === 0 ? (
            <Stack align="center" gap="sm" py={40}>
              <EmptyIllustration src="/pdf%20chat.svg" alt="No PDF chats" />
              <Text fw={600} fz={16} mt={4}>
                No PDF chats
              </Text>
              <Button
                mt={6}
                color="brand"
                leftSection={<IconPlus size={15} />}
                onClick={newModalHandlers.open}
              >
                New Chat
              </Button>
            </Stack>
          ) : (
            <EmptyState
              py={56}
              icon={<IconMessageCircle size={28} />}
              variant="light"
              title="No matching chats"
              description="Try a different search term or start a new chat."
            >
              <EmptyState.Actions>
                <Button
                  color="brand"
                  leftSection={<IconPlus size={15} />}
                  onClick={newModalHandlers.open}
                >
                  New Chat
                </Button>
              </EmptyState.Actions>
            </EmptyState>
          )
        ) : (
          <Stack gap={10}>
            {filteredChats.map((chat) => {
              const glow = isHighlighted(chat.title, ...chat.docNames);
              return (
                <div
                  key={chat.id}
                  role="button"
                  tabIndex={0}
                  className={`${classes.inboxRow}${glow ? " edunexa-glow" : ""}`}
                  data-highlighted={glow ? "true" : undefined}
                  onClick={() => openChat(chat)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openChat(chat);
                    }
                  }}
                >
                  <Group gap="md" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
                    <span className={classes.inboxKeycap}>
                      <IconMessageCircle size={17} stroke={1.75} />
                    </span>

                    <Text fz={14} fw={600} truncate>
                      {chat.title}
                    </Text>
                  </Group>

                  <Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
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
                            deletePdfChat(chat.id);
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
          title="New PDF Chat"
          size="md"
        >
          <form onSubmit={handleCreateChat}>
            <Stack gap="md">
              <TextInput
                label="Chat title"
                placeholder="e.g. Deadlocks & Banker's Algorithm"
                value={newTitle}
                onChange={(e) => setNewTitle(e.currentTarget.value)}
              />

              <MultiSelect
                label="Select document(s)"
                placeholder="Choose one or more PDFs"
                data={availablePdfNames}
                value={newDocs}
                onChange={setNewDocs}
                searchable
                required
              />

              <Group justify="flex-end" mt="xs">
                <Button variant="default" onClick={newModalHandlers.close}>
                  Cancel
                </Button>
                <Button type="submit" color="brand" disabled={newDocs.length === 0}>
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

  const docName = activeDocName ?? availablePdfNames[0];
  const realDocData = matchedDoc ? realPagesByDocId[matchedDoc.id] : undefined;
  const mockDocPages = pdfPagesByDoc[docName];

  const availablePages =
    realDocData && realDocData.pages.length > 0
      ? realDocData.pages.map((p) => p.page)
      : mockDocPages
        ? Object.keys(mockDocPages).map(Number).sort((a, b) => a - b)
        : [1];

  const currentRealPage =
    realDocData && realDocData.pages.length > 0
      ? realDocData.pages.find((p) => p.page === activePage) ?? realDocData.pages[0]
      : null;

  const currentMockSource: PdfSourcePage =
    mockDocPages?.[activePage] ?? mockDocPages?.[12] ?? { ...fallbackPage, page: activePage };

  const currentPageNumber = currentRealPage ? currentRealPage.page : currentMockSource.page;
  const currentTotalPages = currentRealPage
    ? Math.max(realDocData?.total_pages || 0, realDocData?.pages.length || 1)
    : currentMockSource.totalPages;

  // Find a citation quote for the current page from the most recent assistant messages to highlight
  const activePageQuote = (() => {
    for (let i = activeChat.messages.length - 1; i >= 0; i -= 1) {
      const m = activeChat.messages[i];
      if (m.role !== "assistant" || !m.citations?.length) continue;
      const match = m.citations.find((c) => c.page === currentPageNumber && c.quote?.trim());
      if (match) return match.quote.replace(/^[“"]|[”"]$/g, "").trim();
    }
    return null;
  })();

  const stepPage = (dir: -1 | 1) => {
    const idx = availablePages.indexOf(currentPageNumber);
    if (idx === -1) {
      setActivePage(availablePages[0]);
      return;
    }
    const nextIdx = Math.max(0, Math.min(availablePages.length - 1, idx + dir));
    setActivePage(availablePages[nextIdx]);
  };

  const sendQuestion = async (rawText: string) => {
    const q = rawText.trim();
    if (!q || sending) return;

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (hasAuthToken() && uuidRe.test(activeChat.id)) {
      setInput("");
      setSending(true);
      const res = await sendPdfChatMessageApi(activeChat.id, q);
      setSending(false);

      if (res.ok) {
        appendPdfChatMessage(activeChat.id, res.data.userMessage);
        appendPdfChatMessage(activeChat.id, res.data.assistantMessage);
        if (res.data.assistantMessage.citations?.[0]?.page) {
          setActivePage(res.data.assistantMessage.citations[0].page);
        }
        void refreshUsageFromBackend();
        return;
      }

      if (res.error.status !== 0) {
        notifications.show({
          title: "Chat request failed",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    if (!consumeAiRequest("chat")) return;

    const userMsg: ChatMessage = {
      id: uid("pm"),
      role: "user",
      content: q,
      createdAt: "Just now",
    };
    appendPdfChatMessage(activeChat.id, userMsg);
    setInput("");
    setSending(true);
    await delay(600);

    const lower = q.toLowerCase();
    const outOfScope = /invented|dijkstra|weather|price|movie|president/i.test(lower);

    let reply: ChatMessage;
    if (outOfScope) {
      reply = {
        id: uid("pm"),
        role: "assistant",
        content: `I could not find this in ${docName}. Try rephrasing your question.`,
        notFound: true,
        createdAt: "Just now",
      };
    } else if (lower.includes("circular")) {
      setActivePage(13);
      reply = {
        id: uid("pm"),
        role: "assistant",
        content: "Circular wait is the fourth Coffman condition described in your slides:",
        bullets: [
          {
            text: "A closed chain {P0, P1, …, Pn} exists where each process waits for a resource held by the next",
            page: 13,
          },
          {
            text: "Imposing an ascending resource ordering breaks circular wait altogether",
            page: 13,
          },
        ],
        citations: [
          {
            page: 13,
            quote: "“Circular wait closes the dependency chain: P0 → R1 → P1 → R0 → P0.”",
          },
        ],
        createdAt: "Just now",
      };
    } else {
      setActivePage(18);
      reply = {
        id: uid("pm"),
        role: "assistant",
        content: `From ${docName}, here is the grounded answer:`,
        bullets: [
          {
            text: "Deadlock avoidance checks whether granting a request leaves the system in a safe state",
            page: 18,
          },
          {
            text: "All four Coffman conditions must hold simultaneously for a deadlock to arise",
            page: 12,
          },
        ],
        citations: [
          {
            page: 18,
            quote:
              "“A state is safe if the system can allocate resources to each process in some safe order…”",
          },
        ],
        createdAt: "Just now",
      };
    }

    appendPdfChatMessage(activeChat.id, reply);
    setSending(false);
    logActivity({
      kind: "chat",
      title: `Asked a question in ${docName}`,
      detail: "Just now",
      when: "Just now",
    });
  };

  const renderHighlightedRealPage = (content: string, quote: string | null) => {
    if (quote && quote.length >= 12) {
      const idx = content.toLowerCase().indexOf(quote.toLowerCase().slice(0, 60));
      if (idx >= 0) {
        const len = Math.min(quote.length, content.length - idx);
        return (
          <Text fz={13} lh={1.68} style={{ whiteSpace: "pre-wrap" }}>
            {content.slice(0, idx)}
            <span className={classes.highlight}>{content.slice(idx, idx + len)}</span>
            {content.slice(idx + len)}
          </Text>
        );
      }
    }
    return (
      <Text fz={13} lh={1.68} style={{ whiteSpace: "pre-wrap" }}>
        {content}
      </Text>
    );
  };

  const sourceViewerContent = (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        <Text fz={12} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
          Source
        </Text>

        <div className={classes.pagePill}>
          <UnstyledButton
            onClick={() => stepPage(-1)}
            aria-label="Previous page"
            disabled={availablePages.indexOf(currentPageNumber) <= 0}
            style={{
              display: "inline-flex",
              opacity: availablePages.indexOf(currentPageNumber) <= 0 ? 0.35 : 1,
            }}
          >
            <IconChevronLeft size={13} />
          </UnstyledButton>
          <span>
            Page {currentPageNumber} / {currentTotalPages}
          </span>
          <UnstyledButton
            onClick={() => stepPage(1)}
            aria-label="Next page"
            disabled={availablePages.indexOf(currentPageNumber) >= availablePages.length - 1}
            style={{
              display: "inline-flex",
              opacity:
                availablePages.indexOf(currentPageNumber) >= availablePages.length - 1 ? 0.35 : 1,
            }}
          >
            <IconChevronRight size={13} />
          </UnstyledButton>
        </div>
      </Group>

      <div className={classes.paperSheet}>
        <ScrollArea.Autosize mah={460} offsetScrollbars>
          {loadingPagesForDocId && matchedDoc?.id === loadingPagesForDocId ? (
            <Group justify="center" py="xl">
              <Loader size="sm" />
            </Group>
          ) : currentRealPage ? (
            <Stack gap="sm" pr={4}>
              <Text fw={700} fz={14}>
                {currentRealPage.section_title || `${docName} — Page ${currentRealPage.page}`}
              </Text>
              {renderHighlightedRealPage(currentRealPage.content, activePageQuote)}
            </Stack>
          ) : (
            <Stack gap="sm" pr={4}>
              <Text fw={700} fz={14}>
                {currentMockSource.heading}
              </Text>
              <Text fz={13} lh={1.65}>
                {currentMockSource.leadBeforeHighlight}
                <span className={classes.highlight}>{currentMockSource.highlighted}</span>
                {currentMockSource.leadAfterHighlight}
              </Text>
              <Stack gap={6} mt={4}>
                {currentMockSource.items.map((item, i) => (
                  <Text key={i} fz={13} lh={1.6} c="dimmed">
                    {item}
                  </Text>
                ))}
              </Stack>
            </Stack>
          )}
        </ScrollArea.Autosize>
      </div>
    </Stack>
  );

  return (
    <Stack gap={0}>
      {/* Chat Room Header */}
      <Group justify="space-between" align="center" gap="sm" wrap="wrap" className={classes.headerBar}>
        <Group gap="sm" wrap="wrap">
          <UnstyledButton
            className={classes.backBtn}
            onClick={() => setActiveChatId(null)}
          >
            <IconArrowLeft size={14} />
            <span>Back to Inbox</span>
          </UnstyledButton>

          <Text fw={600} fz={15} lts="-0.02em">
            {activeChat.title}
          </Text>
        </Group>

        <Group gap="xs" wrap="wrap">
          {activeChat.docNames.length > 1 ? (
            <Select
              w={250}
              leftSection={<IconFileText size={14} />}
              data={activeChat.docNames}
              value={docName}
              onChange={(v) => v && setSelectedDocName(v)}
              classNames={{ input: classes.docSelectInput }}
              aria-label="Switch attached PDF"
            />
          ) : (
            <span className={classes.docBadge}>{docName}</span>
          )}

          <Box hiddenFrom="lg">
            <Button
              variant="default"
              size="xs"
              leftSection={<IconBook size={14} />}
              onClick={drawerHandlers.open}
            >
              Source (p. {currentPageNumber})
            </Button>
          </Box>
        </Group>
      </Group>

      {/* Split-Pane Reader */}
      <div className={classes.splitGrid}>
        {/* Left Pane: Editorial Chat Stream (58%) */}
        <div className={classes.chatPane}>
          <ScrollArea.Autosize mah={470} offsetScrollbars>
            <Stack gap="lg" pr={4} pb="md">
              {activeChat.messages.length === 0 && (
                <Text fz="sm" c="dimmed" ta="center" py="xl">
                  Ask any question about {activeChat.docNames.join(", ")}. Every answer cites the
                  exact page.
                </Text>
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

                    <div style={{ flex: 1, minWidth: 0 }}>
                      {m.notFound ? (
                        <div className={classes.notFoundCallout}>
                          <Group gap={8} mb={4} wrap="nowrap">
                            <IconAlertTriangle size={14} color="#D97706" />
                            <Text fz={12.5} fw={600}>
                              Not found in this document
                            </Text>
                          </Group>
                          <Text fz={13} c="dimmed">
                            {m.content}
                          </Text>
                        </div>
                      ) : (
                        <Stack gap="xs">
                          <FormattedChatText text={m.content} />

                          {m.bullets && m.bullets.length > 0 && (
                            <List spacing={6} size="sm" styles={{ itemLabel: { lineHeight: 1.6 } }}>
                              {m.bullets.map((b, i) => (
                                <List.Item key={i}>
                                  <FormattedChatText text={b.text} inline />{" "}
                                  {b.page && (
                                    <UnstyledButton onClick={() => setActivePage(b.page!)} ml={2}>
                                      <span
                                        className={classes.pageTag}
                                        data-active={activePage === b.page || undefined}
                                      >
                                        p. {b.page}
                                      </span>
                                    </UnstyledButton>
                                  )}
                                </List.Item>
                              ))}
                            </List>
                          )}

                          {m.citations?.map((cit, idx) => (
                            <div key={idx} className={classes.quoteBlock}>
                              <Text fz={12.5} component="span" fw={600}>
                                Source · page {cit.page}:
                              </Text>{" "}
                              <span>{cit.quote}</span>
                            </div>
                          ))}
                        </Stack>
                      )}
                    </div>
                  </Group>
                ),
              )}

              {sending && (
                <Group gap="sm" wrap="nowrap">
                  <span className={classes.aiAvatar}>
                    <IconSparkles size={13} stroke={2} />
                  </span>
                  <Loader size="xs" type="dots" />
                </Group>
              )}

              <Group gap="xs" wrap="wrap" pt={4}>
                {["Summarize this PDF", "Key exam topics", "Give an example"].map((chip) => (
                  <Button
                    key={chip}
                    size="compact-xs"
                    variant="default"
                    radius="md"
                    onClick={() => sendQuestion(chip)}
                  >
                    {chip}
                  </Button>
                ))}
              </Group>
            </Stack>
          </ScrollArea.Autosize>

          {/* Floating Command-Style Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className={classes.composer}
          >
            <TextInput
              style={{ flex: 1 }}
              placeholder="Ask a question about this PDF…"
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              classNames={{ input: classes.composerInput }}
            />
            <ActionIcon
              type="submit"
              size={32}
              radius="md"
              variant="filled"
              color="brand"
              loading={sending}
              aria-label="Send question"
            >
              <IconSend2 size={16} />
            </ActionIcon>
          </form>
        </div>

        {/* Right Pane: Paper Source Viewer (42%) */}
        <Box visibleFrom="lg" className={classes.sourcePane}>
          {sourceViewerContent}
        </Box>
      </div>

      <Drawer
        opened={drawerOpened}
        onClose={drawerHandlers.close}
        title="Source viewer"
        position="right"
        size="md"
      >
        {sourceViewerContent}
      </Drawer>
    </Stack>
  );
}
