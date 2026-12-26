"use client";

import {
  ActionIcon,
  Button,
  CopyButton,
  EmptyState,
  Group,
  List,
  Loader,
  Menu,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useSearchParams } from "next/navigation";
import {
  IconArrowLeft,
  IconCheck,
  IconCopy,
  IconDots,
  IconDownload,
  IconFileText,
  IconNotes,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { useHighlightItem } from "@/hooks/useHighlightItem";
import { hasAuthToken } from "@/lib/api-client";
import { delay } from "@/lib/mock-api";
import { generateNoteApi } from "@/services/workspace.service";
import { consumeAiRequest, refreshUsageFromBackend } from "@/stores/session";
import {
  addPendingNote,
  createNote,
  deleteNote,
  replaceNote,
  updateNote,
  useWorkspace,
} from "@/stores/workspace";
import type { Note, NoteStyle } from "@/types";
import classes from "./NotesView.module.css";

function noteToMarkdown(note: Note): string {
  const lines = [`# ${note.title}`, `_Generated from ${note.source}_`, ""];
  note.sections.forEach((sec) => {
    lines.push(`## ${sec.heading}`);
    sec.points.forEach((p) => lines.push(`- ${p}`));
    lines.push("");
  });
  return lines.join("\n");
}

function noteToPlainText(note: Note): string {
  const lines = [note.title, `Generated from ${note.source}`, ""];
  note.sections.forEach((sec) => {
    lines.push(sec.heading);
    sec.points.forEach((p) => lines.push(`  • ${p}`));
    lines.push("");
  });
  return lines.join("\n");
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function NotesView() {
  const notes = useWorkspace((s) => s.notes);
  const { isHighlighted } = useHighlightItem();
  const docs = useWorkspace((s) => s.documents.filter((d) => d.status === "ready"));

  const searchParams = useSearchParams();
  // Default: null shows the Notes List screen (or opens directly when ?note=<id> is passed)
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => searchParams.get("note"));
  const [searchQuery, setSearchQuery] = useState("");

  // New Note Modal state
  const [newModalOpened, newModalHandlers] = useDisclosure(false);
  const [selectedDocName, setSelectedDocName] = useState<string | null>(null);
  const [style, setStyle] = useState<NoteStyle>("concise");

  // Rename Modal state
  const [renameTarget, setRenameTarget] = useState<Note | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Edit Note Modal state
  const [editOpened, editHandlers] = useDisclosure(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? null;

  const segmentedClassNames = {
    root: classes.segmentedRoot,
    indicator: classes.segmentedIndicator,
    label: classes.segmentedLabel,
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDocName) return;

    if (!hasAuthToken() && !consumeAiRequest("quizNotes")) return;

    const docNameSnapshot = selectedDocName;
    const styleSnapshot = style;
    const cleanTitle = docNameSnapshot.replace(/\.[^.]+$/, "").replace(/_/g, " ");

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const matchedDoc = docs.find((d) => d.name === docNameSnapshot);
    const docUuid = matchedDoc && uuidRe.test(matchedDoc.id) ? matchedDoc.id : null;

    const tempId = addPendingNote({
      title: cleanTitle,
      source: docNameSnapshot,
      style: styleSnapshot,
    });

    setSelectedDocName(null);
    newModalHandlers.close();

    void (async () => {
      if (hasAuthToken()) {
        const res = await generateNoteApi({
          title: cleanTitle,
          source: docUuid ? "document" : "topic",
          topic: cleanTitle,
          ...(docUuid ? { document_ids: [docUuid] } : {}),
          style: styleSnapshot,
        });

        if (res.ok) {
          replaceNote(tempId, res.data);
          void refreshUsageFromBackend();
          notifications.show({
            title: "Magic Notes ready",
            message: `Generated ${styleSnapshot} notes for “${res.data.title}”.`,
            color: "teal",
          });
          return;
        }

        if (res.error.status !== 0) {
          deleteNote(tempId);
          notifications.show({
            title: "Could not generate notes",
            message: res.error.message,
            color: "red",
          });
          return;
        }
      }

      await delay(650);
      deleteNote(tempId);
      const created = createNote({ title: cleanTitle, source: docNameSnapshot, style: styleSnapshot });
      notifications.show({
        title: "Magic Notes ready",
        message: `Generated ${styleSnapshot} notes for “${created.title}”.`,
        color: "teal",
      });
    })();
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    updateNote(renameTarget.id, { title: renameValue.trim() });
    setRenameTarget(null);
    notifications.show({ title: "Renamed", message: "Note title updated.", color: "teal" });
  };

  const openEditor = () => {
    if (!activeNote) return;
    setEditTitle(activeNote.title);
    setEditBody(
      activeNote.sections
        .map((s) => `${s.heading}\n${s.points.map((p) => `- ${p}`).join("\n")}`)
        .join("\n\n"),
    );
    editHandlers.open();
  };

  const saveEditor = () => {
    if (!activeNote) return;
    const blocks = editBody
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    const parsed = blocks.map((block, idx) => {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const heading = lines[0] ?? `${idx + 1}. Section`;
      const points = lines.slice(1).map((l) => l.replace(/^[-•*]\s*/, ""));
      return { heading, points: points.length ? points : [heading] };
    });
    updateNote(activeNote.id, {
      title: editTitle.trim() || activeNote.title,
      sections: parsed.length ? parsed : activeNote.sections,
    });
    editHandlers.close();
    notifications.show({ title: "Note saved", message: "Your changes were saved.", color: "teal" });
  };

  /* ---------------- Notes List Screen (Default) ---------------- */

  if (!activeNote) {
    const q = searchQuery.trim().toLowerCase();
    const filteredNotes = notes.filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q),
    );

    return (
      <Stack gap={24}>
        <Group justify="space-between" align="center" gap="md" wrap="wrap">
          <Group gap="sm" align="center">
            <Text fw={600} fz={18} lts="-0.02em">
              Magic Notes
            </Text>
            <span className={classes.countBadge}>{notes.length}</span>
          </Group>

          <Group gap="sm" wrap="wrap">
            <TextInput
              w={{ base: "100%", xs: 240 }}
              placeholder="Search notes…"
              leftSection={<IconSearch size={15} />}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.currentTarget.value)}
            />
            <Button
              color="brand"
              leftSection={<IconPlus size={16} />}
              className={classes.newNotePrimary}
              onClick={newModalHandlers.open}
            >
              New Note
            </Button>
          </Group>
        </Group>

        {filteredNotes.length === 0 ? (
          <EmptyState
            py={56}
            icon={<IconNotes size={28} />}
            variant="light"
            title={notes.length === 0 ? "No notes yet" : "No matching notes"}
            description={
              notes.length === 0
                ? "Generate structured study notes from text, a PDF, a web link, or an image."
                : "Try a different search term or create a new note."
            }
          >
            <EmptyState.Actions>
              <Button
                color="brand"
                leftSection={<IconPlus size={15} />}
                onClick={newModalHandlers.open}
              >
                New Note
              </Button>
            </EmptyState.Actions>
          </EmptyState>
        ) : (
          <Stack gap={10}>
            {filteredNotes.map((note) => {
              const isProcessing = note.status === "processing";
              const glow = isHighlighted(note.title, note.source);
              return (
                <div
                  key={note.id}
                  role={isProcessing ? undefined : "button"}
                  tabIndex={isProcessing ? undefined : 0}
                  className={`${classes.noteRow}${isProcessing ? ` ${classes.processingRow}` : ""}${glow ? " edunexa-glow" : ""}`}
                  data-highlighted={glow ? "true" : undefined}
                  onClick={() => {
                    if (!isProcessing) setActiveNoteId(note.id);
                  }}
                  onKeyDown={(e) => {
                    if (!isProcessing && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setActiveNoteId(note.id);
                    }
                  }}
                >
                  <Group gap="md" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
                    <span className={classes.noteKeycap}>
                      {isProcessing ? (
                        <Loader size={16} color="brand" />
                      ) : (
                        <IconNotes size={17} stroke={1.75} />
                      )}
                    </span>

                    <div style={{ minWidth: 0 }}>
                      <Text fz={14} fw={600} truncate>
                        {note.title}
                      </Text>
                      {isProcessing && (
                        <Text fz={12} c="dimmed" ff="monospace">
                          Generating {note.targetStyle ?? note.style} notes…
                        </Text>
                      )}
                    </div>
                  </Group>

                  <Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
                    {isProcessing ? (
                      <span className={classes.processingPill}>
                        <Loader size={11} color="brand" />
                        Generating…
                      </span>
                    ) : (
                      <>
                        <Text fz={12} c="dimmed" ff="monospace" visibleFrom="xs">
                          {note.createdAt}
                        </Text>

                        <Menu position="bottom-end" width={150} shadow="md">
                          <Menu.Target>
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              size="sm"
                              aria-label="Note options"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <IconDots size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                            <Menu.Item
                              leftSection={<IconPencil size={14} />}
                              onClick={() => {
                                setRenameTarget(note);
                                setRenameValue(note.title);
                              }}
                            >
                              Rename
                            </Menu.Item>
                            <Menu.Item
                              color="red"
                              leftSection={<IconTrash size={14} />}
                              onClick={() => {
                                deleteNote(note.id);
                                notifications.show({
                                  title: "Note deleted",
                                  message: `Removed “${note.title}”.`,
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

        {/* New Note Modal */}
        <Modal
          opened={newModalOpened}
          onClose={newModalHandlers.close}
          title="New Magic Note"
          size="md"
        >
          <form onSubmit={handleGenerate}>
            <Stack gap="md">
              <div>
                <Group justify="space-between" align="center" mb={6}>
                  <Text fz={13} fw={500}>
                    Select document
                  </Text>
                  <Button
                    component={Link}
                    href="/documents"
                    variant="subtle"
                    size="compact-xs"
                    leftSection={<IconPlus size={13} />}
                    onClick={newModalHandlers.close}
                  >
                    Add document
                  </Button>
                </Group>
                <Select
                  placeholder={
                    docs.length > 0 ? "Choose a document from My Documents" : "No documents yet — click Add document"
                  }
                  leftSection={<IconFileText size={16} />}
                  data={docs.map((d) => ({ value: d.name, label: d.name }))}
                  value={selectedDocName}
                  onChange={setSelectedDocName}
                  nothingFoundMessage="No ready documents"
                />
              </div>

              <div>
                <Text fz={13} fw={500} mb={6}>
                  Note style
                </Text>
                <SegmentedControl
                  fullWidth
                  value={style}
                  onChange={(v) => setStyle(v as NoteStyle)}
                  classNames={segmentedClassNames}
                  data={[
                    { label: "Concise", value: "concise" },
                    { label: "Detailed", value: "detailed" },
                  ]}
                />
              </div>

              <Group justify="flex-end" mt="xs">
                <Button variant="default" onClick={newModalHandlers.close}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  color="brand"
                  leftSection={<IconSparkles size={15} />}
                  disabled={!selectedDocName}
                >
                  Generate notes
                </Button>
              </Group>
            </Stack>
          </form>
        </Modal>

        {/* Rename Note Modal */}
        <Modal
          opened={Boolean(renameTarget)}
          onClose={() => setRenameTarget(null)}
          title="Rename note"
          size="sm"
        >
          <form onSubmit={handleRenameSubmit}>
            <Stack gap="md">
              <TextInput
                label="Note title"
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

  /* ---------------- Note Detail Screen ---------------- */

  return (
    <Stack gap={24}>
      <Group justify="space-between" align="center" gap="sm" wrap="wrap" className={classes.headerBar}>
        <Group gap="sm" wrap="wrap">
          <UnstyledButton className={classes.backBtn} onClick={() => setActiveNoteId(null)}>
            <IconArrowLeft size={14} />
            <span>Back to Notes</span>
          </UnstyledButton>

          <div>
            <Text fw={600} fz={16} lts="-0.02em">
              {activeNote.title}
            </Text>
            <Text fz={12} c="dimmed">
              Generated from {activeNote.source}
            </Text>
          </div>
        </Group>

        <Group gap={6} wrap="wrap">
          <Button
            variant="default"
            size="xs"
            leftSection={<IconPencil size={14} />}
            onClick={openEditor}
          >
            Edit
          </Button>

          <CopyButton value={noteToPlainText(activeNote)}>
            {({ copied, copy }) => (
              <Button
                variant="default"
                size="xs"
                leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                onClick={copy}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            )}
          </CopyButton>

          <Button
            variant="default"
            size="xs"
            leftSection={<IconDownload size={14} />}
            onClick={() =>
              downloadBlob(
                `${activeNote.title.replace(/\s+/g, "_")}.md`,
                noteToMarkdown(activeNote),
                "text/markdown;charset=utf-8",
              )
            }
          >
            .md
          </Button>

          <Button
            variant="default"
            size="xs"
            leftSection={<IconDownload size={14} />}
            onClick={() =>
              downloadBlob(
                `${activeNote.title.replace(/\s+/g, "_")}.txt`,
                noteToPlainText(activeNote),
                "text/plain;charset=utf-8",
              )
            }
          >
            .txt
          </Button>

          <Tooltip label="Delete note">
            <ActionIcon
              color="red"
              variant="light"
              size={30}
              aria-label="Delete note"
              onClick={() => {
                deleteNote(activeNote.id);
                setActiveNoteId(null);
                notifications.show({ title: "Note deleted", message: "Removed from saved notes." });
              }}
            >
              <IconTrash size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <Stack gap="lg" maw={820}>
        {activeNote.sections.map((sec) => (
          <div key={sec.heading}>
            <Text fw={700} fz={15} mb={8}>
              {sec.heading}
            </Text>
            <List spacing={8} size="sm" styles={{ itemLabel: { lineHeight: 1.65 } }}>
              {sec.points.map((pt, idx) => (
                <List.Item key={idx}>{pt}</List.Item>
              ))}
            </List>
          </div>
        ))}
      </Stack>

      <Modal opened={editOpened} onClose={editHandlers.close} title="Edit note" size="lg">
        <Stack gap="sm">
          <TextInput
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.currentTarget.value)}
          />
          <Textarea
            label="Sections (separate sections with a blank line)"
            minRows={10}
            autosize
            value={editBody}
            onChange={(e) => setEditBody(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={editHandlers.close}>
              Cancel
            </Button>
            <Button color="brand" onClick={saveEditor}>
              Save note
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
