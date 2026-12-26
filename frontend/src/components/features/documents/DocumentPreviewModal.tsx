"use client";

import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Modal,
  Paper,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconBrandYoutube,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconFileText,
  IconPhoto,
  IconPlayerPause,
  IconPlayerPlay,
  IconWorld,
} from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import type { StudyDocument, StudyTool } from "@/types";

interface PdfMockPage {
  heading: string;
  body: string[];
}

const pdfPagesByName: Record<string, PdfMockPage[]> = {
  "OS_Lecture_05_Deadlocks.pdf": [
    {
      heading: "1. Introduction to Deadlocks",
      body: [
        "A deadlock occurs when a set of processes are permanently blocked because each process holds a resource and waits for another resource held by another process in the same set.",
        "Resource types (R1, R2, …, Rm) include CPU cycles, memory space, mutex locks, and I/O devices. Each process utilizes a resource in three phases: Request, Use, and Release.",
      ],
    },
    {
      heading: "2. Necessary Conditions (Coffman)",
      body: [
        "A deadlock situation can arise if and only if four conditions hold simultaneously in a system: (1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, and (4) Circular Wait.",
        "Breaking any single one of these four conditions guarantees that a deadlock cannot occur.",
      ],
    },
    {
      heading: "3. Banker’s Algorithm & Safe State",
      body: [
        "A system is in a safe state if there exists a safe sequence <P1, P2, …, Pn> such that for each Pi, the resources that Pi can still request can be satisfied by currently available resources plus resources held by all Pj with j < i.",
        "If a system is in a safe state, no deadlocks exist. If it is in an unsafe state, deadlock is possible.",
      ],
    },
  ],
  "DBMS_Normalization_Slides.pdf": [
    {
      heading: "Slide 1 — Why Normalize?",
      body: [
        "Normalization organizes relational database tables to minimize data redundancy and eliminate insertion, update, and deletion anomalies.",
        "We decompose relations using functional dependencies (X → Y) while preserving lossless join and dependency preservation.",
      ],
    },
    {
      heading: "Slide 2 — 1NF, 2NF & 3NF",
      body: [
        "1NF: Every attribute contains only atomic (indivisible) values.",
        "2NF: In 1NF and no non-prime attribute is partially dependent on any candidate key.",
        "3NF: In 2NF and no non-prime attribute is transitively dependent on any candidate key.",
      ],
    },
    {
      heading: "Slide 3 — Boyce-Codd Normal Form (BCNF)",
      body: [
        "A relation schema R is in BCNF if for every non-trivial functional dependency X → Y that holds on R, X is a superkey of R.",
        "Every BCNF relation is in 3NF, though some 3NF relations with overlapping composite candidate keys are not in BCNF.",
      ],
    },
  ],
  "Networks_Chapter3_scan.pdf": [
    {
      heading: "Chapter 3 — Transport Layer Overview",
      body: [
        "The transport layer provides logical communication between application processes running on different hosts, whereas the network layer provides logical communication between hosts.",
        "TCP offers reliable, in-order byte-stream delivery with congestion and flow control; UDP offers lightweight, connectionless datagram delivery.",
      ],
    },
    {
      heading: "TCP Three-Way Handshake",
      body: [
        "Step 1 (SYN): Client sends a SYN segment with initial sequence number client_isn.",
        "Step 2 (SYN-ACK): Server allocates buffers and responds with SYN=1, ack=client_isn+1, and server_isn.",
        "Step 3 (ACK): Client acknowledges server_isn+1; connection is now ESTABLISHED.",
      ],
    },
  ],
};

const fallbackPdfPages = (name: string): PdfMockPage[] => [
  {
    heading: `${name} — Page 1`,
    body: [
      "Document text has been extracted and indexed for EduNexa AI study tools.",
      "You can ask questions with page citations in Chat with PDF, generate flashcards, create structured Magic Notes, or take a practice quiz directly from this material.",
    ],
  },
  {
    heading: `${name} — Key Concepts`,
    body: [
      "Core definitions, formulas, and section summaries extracted from the uploaded file appear here for quick reading and review.",
    ],
  },
];

const toolLabels: Record<StudyTool, { label: string; href: (doc: StudyDocument) => string }> = {
  chat: {
    label: "Open in Chat",
    href: (doc) => (doc.type === "youtube" ? "/chat-youtube" : `/chat-pdf?doc=${doc.id}`),
  },
  cards: { label: "Flashcards", href: (doc) => `/flashcards?doc=${doc.id}` },
  notes: { label: "Magic Notes", href: (doc) => `/notes?doc=${doc.id}` },
  quiz: { label: "Quiz", href: (doc) => `/quizzes?doc=${doc.id}` },
};

function extractYouTubeId(meta?: string, name?: string): string | null {
  const candidates = [meta, name].filter(Boolean) as string[];
  for (const raw of candidates) {
    const trimmed = raw.trim();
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
      // fall through to regex
    }
    const fallback = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|YouTube video\s+)([\w-]{11})/);
    if (fallback) return fallback[1];
  }
  return null;
}

export function DocumentPreviewModal({
  doc,
  blobUrl,
  onClose,
}: {
  doc: StudyDocument | null;
  blobUrl?: string;
  onClose: () => void;
}) {
  const [pageIdx, setPageIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  if (!doc) return null;

  const pdfPages = pdfPagesByName[doc.name] ?? fallbackPdfPages(doc.name);
  const safePageIdx = Math.min(pageIdx, pdfPages.length - 1);
  const currentPage = pdfPages[safePageIdx];

  const Icon =
    doc.type === "pdf"
      ? IconFileText
      : doc.type === "youtube"
        ? IconBrandYoutube
        : doc.type === "image"
          ? IconPhoto
          : IconWorld;

  return (
    <Modal
      opened={!!doc}
      onClose={() => {
        setPageIdx(0);
        setPlaying(false);
        onClose();
      }}
      size="xl"
      radius="lg"
      centered
      title={
        <Group gap="sm" wrap="nowrap">
          <Icon size={18} stroke={1.75} color="#475569" />
          <div style={{ minWidth: 0 }}>
            <Text fw={600} fz={14.5} truncate maw={480}>
              {doc.name}
            </Text>
            <Text fz={11.5} c="dimmed" ff="monospace">
              {doc.type.toUpperCase()} · {doc.size} · {doc.addedAt}
            </Text>
          </div>
        </Group>
      }
    >
      <Stack gap="md">
        {/* PDF Viewer */}
        {doc.type === "pdf" &&
          (blobUrl ? (
            <Box
              h={480}
              style={{
                borderRadius: 10,
                overflow: "hidden",
                border: "1px solid var(--app-border)",
              }}
            >
              <iframe
                src={blobUrl}
                title={doc.name}
                style={{ width: "100%", height: "100%", border: 0 }}
              />
            </Box>
          ) : (
            <Stack gap="sm">
              <Group justify="space-between" align="center">
                <Text fz={11.5} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Document Preview
                </Text>
                <Group gap={6}>
                  <ActionIcon
                    variant="default"
                    size="sm"
                    disabled={safePageIdx === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                    aria-label="Previous page"
                  >
                    <IconChevronLeft size={14} />
                  </ActionIcon>
                  <Text fz={12} ff="monospace" c="dimmed" px={4}>
                    Page {safePageIdx + 1} / {pdfPages.length}
                  </Text>
                  <ActionIcon
                    variant="default"
                    size="sm"
                    disabled={safePageIdx >= pdfPages.length - 1}
                    onClick={() => setPageIdx((p) => Math.min(pdfPages.length - 1, p + 1))}
                    aria-label="Next page"
                  >
                    <IconChevronRight size={14} />
                  </ActionIcon>
                </Group>
              </Group>

              <Paper
                withBorder
                p="xl"
                radius="md"
                style={{ background: "var(--app-surface-subtle)" }}
              >
                <ScrollArea h={320} offsetScrollbars scrollbarSize={6}>
                  <Stack gap="md" pr="sm">
                    <Text fw={700} fz="md">
                      {currentPage.heading}
                    </Text>
                    {currentPage.body.map((para, i) => (
                      <Text key={i} fz="sm" lh={1.7}>
                        {para}
                      </Text>
                    ))}
                  </Stack>
                </ScrollArea>
              </Paper>
            </Stack>
          ))}

        {/* Image Viewer */}
        {doc.type === "image" && (
          <Stack gap="sm">
            <Paper
              withBorder
              p="md"
              radius="md"
              style={{
                background: "var(--app-surface-subtle)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                minHeight: 260,
              }}
            >
              {blobUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={blobUrl}
                  alt={doc.name}
                  style={{ maxWidth: "100%", maxHeight: 360, objectFit: "contain", borderRadius: 8 }}
                />
              ) : (
                <svg
                  width="460"
                  height="200"
                  viewBox="0 0 460 200"
                  fill="none"
                  aria-label="ER diagram preview"
                  style={{ maxWidth: "100%", height: "auto" }}
                >
                  <rect x="20" y="70" width="120" height="56" rx="8" fill="#FFFFFF" stroke="#4F46E5" strokeWidth="2" />
                  <text x="80" y="103" textAnchor="middle" fill="#0F172A" fontSize="14" fontWeight="600">
                    Student
                  </text>
                  <line x1="140" y1="98" x2="188" y2="98" stroke="#64748B" strokeWidth="1.75" />
                  <polygon points="230,66 274,98 230,130 186,98" fill="#EEF2FF" stroke="#4F46E5" strokeWidth="2" />
                  <text x="230" y="102" textAnchor="middle" fill="#4F46E5" fontSize="12" fontWeight="600">
                    Enrolls
                  </text>
                  <line x1="274" y1="98" x2="320" y2="98" stroke="#64748B" strokeWidth="1.75" />
                  <rect x="320" y="70" width="120" height="56" rx="8" fill="#FFFFFF" stroke="#4F46E5" strokeWidth="2" />
                  <text x="380" y="103" textAnchor="middle" fill="#0F172A" fontSize="14" fontWeight="600">
                    Course
                  </text>
                  <text x="164" y="88" textAnchor="middle" fill="#64748B" fontSize="11">M</text>
                  <text x="296" y="88" textAnchor="middle" fill="#64748B" fontSize="11">N</text>
                </svg>
              )}
            </Paper>
            <Text fz="xs" c="dimmed">
              OCR extracted: Many-to-many relationship between Student (student_id, name) and Course
              (course_code, credits) resolved via Enrollment table.
            </Text>
          </Stack>
        )}

        {/* YouTube Viewer */}
        {doc.type === "youtube" && (() => {
          const ytId = extractYouTubeId(doc.meta, doc.name);
          return (
            <Stack gap="sm">
              {ytId ? (
                <Box
                  style={{
                    position: "relative",
                    aspectRatio: "16 / 9",
                    borderRadius: 12,
                    background: "#09090B",
                    overflow: "hidden",
                    border: "1px solid var(--app-border)",
                  }}
                >
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&iv_load_policy=3`}
                    title={doc.name}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    style={{ width: "100%", height: "100%", border: 0, display: "block" }}
                  />
                </Box>
              ) : (
                <Box
                  role="button"
                  tabIndex={0}
                  onClick={() => setPlaying((p) => !p)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      setPlaying((p) => !p);
                    }
                  }}
                  style={{
                    position: "relative",
                    aspectRatio: "16 / 9",
                    borderRadius: 12,
                    background: "#09090B",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    overflow: "hidden",
                  }}
                >
                  <Box
                    w={52}
                    h={52}
                    style={{
                      borderRadius: "50%",
                      background: "rgba(255,255,255,0.12)",
                      border: "1px solid rgba(255,255,255,0.22)",
                      display: "grid",
                      placeItems: "center",
                      color: "#FFFFFF",
                    }}
                  >
                    {playing ? <IconPlayerPause size={22} /> : <IconPlayerPlay size={22} />}
                  </Box>
                </Box>
              )}
              <Text fz="xs" c="dimmed" ff="monospace" truncate>
                {doc.meta}
              </Text>
            </Stack>
          );
        })()}

        {/* Web Article Viewer */}
        {doc.type === "web" && (
          <Paper withBorder p="lg" radius="md" style={{ background: "var(--app-surface-subtle)" }}>
            <Stack gap="sm">
              <Group justify="space-between">
                <Badge variant="light" color="gray">
                  Web Article
                </Badge>
                <Text fz="xs" ff="monospace" c="dimmed" truncate maw={360}>
                  {doc.meta}
                </Text>
              </Group>
              <Text fz="sm" lh={1.65}>
                Extracted clean reader text from this webpage. Use Magic Notes or Flashcards to turn
                the key sections into study materials.
              </Text>
            </Stack>
          </Paper>
        )}

        <Divider />

        {/* Footer actions */}
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap">
            {doc.status === "ready" &&
              doc.usableIn.map((tool) => {
                const t = toolLabels[tool];
                return (
                  <Button
                    key={tool}
                    component={Link}
                    href={t.href(doc)}
                    size="xs"
                    variant={tool === "chat" ? "filled" : "default"}
                    rightSection={<IconExternalLink size={13} />}
                    onClick={onClose}
                  >
                    {t.label}
                  </Button>
                );
              })}
          </Group>
          <Button variant="subtle" color="gray" size="xs" onClick={onClose}>
            Close
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
