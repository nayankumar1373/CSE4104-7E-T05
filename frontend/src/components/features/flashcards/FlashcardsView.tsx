"use client";

import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  EmptyState,
  Group,
  Loader,
  Menu,
  Modal,
  Popover,
  ScrollArea,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconArrowRight,
  IconCards,
  IconCheck,
  IconDots,
  IconInfoCircle,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSelector,
  IconSparkles,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyIllustration } from "@/components/common/EmptyIllustration";
import { useHighlightItem } from "@/hooks/useHighlightItem";
import { hasAuthToken } from "@/lib/api-client";
import { percent } from "@/lib/format";
import { delay } from "@/lib/mock-api";
import { generateFlashcardsApi } from "@/services/workspace.service";
import { consumeAiRequest, refreshUsageFromBackend } from "@/stores/session";
import {
  addPendingFlashcardSet,
  createFlashcardSet,
  deleteFlashcardSet,
  renameFlashcardSet,
  replaceFlashcardSet,
  useWorkspace,
} from "@/stores/workspace";
import type { Difficulty, FlashcardSet } from "@/types";
import classes from "./FlashcardsView.module.css";

export function FlashcardsView() {
  const sets = useWorkspace((s) => s.flashcardSets);
  const docs = useWorkspace((s) => s.documents.filter((d) => d.status === "ready"));
  const { isHighlighted } = useHighlightItem();

  const [searchQuery, setSearchQuery] = useState("");
  const [newModalOpened, newModalHandlers] = useDisclosure(false);
  const [topicName, setTopicName] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [cardCount, setCardCount] = useState(10);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");

  const [renameTarget, setRenameTarget] = useState<FlashcardSet | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [detailsTarget, setDetailsTarget] = useState<FlashcardSet | null>(null);

  const segmentedClassNames = {
    root: classes.segmentedRoot,
    indicator: classes.segmentedIndicator,
    label: classes.segmentedLabel,
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const selectedDocs = docs.filter((d) => selectedDocIds.includes(d.id));
    if (selectedDocs.length === 0) return;

    const title =
      topicName.trim() ||
      selectedDocs[0].name.replace(/\.[^.]+$/, "").replace(/_/g, " ");
    const sourceName =
      selectedDocs.length === 1
        ? selectedDocs[0].name
        : `${selectedDocs.length} documents`;
    const countSnapshot = cardCount;
    const difficultySnapshot = difficulty;

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const backendDocIds = selectedDocs.map((d) => d.id).filter((id) => uuidRe.test(id));

    if (!hasAuthToken() && !consumeAiRequest("flashcards")) return;

    // Immediately add a processing card and close the modal so the UI never freezes
    const tempId = addPendingFlashcardSet({
      title,
      source: "document",
      sourceName,
      difficulty: difficultySnapshot,
      targetCount: countSnapshot,
    });
    setTopicName("");
    setSelectedDocIds([]);
    setDocPickerOpen(false);
    newModalHandlers.close();

    if (hasAuthToken()) {
      void (async () => {
        try {
          const res = await generateFlashcardsApi({
            title,
            source: backendDocIds.length > 0 ? "document" : "topic",
            topic: title,
            ...(backendDocIds.length > 0 ? { document_ids: backendDocIds } : {}),
            difficulty: difficultySnapshot,
            count: countSnapshot,
          });

          if (res.ok) {
            replaceFlashcardSet(tempId, res.data);
            void refreshUsageFromBackend();
            notifications.show({
              title: "Flashcards ready",
              message: `Created ${res.data.cards.length} cards for “${res.data.title}”.`,
              color: "teal",
            });
            return;
          }

          if (res.error.status !== 0) {
            deleteFlashcardSet(tempId);
            notifications.show({
              title: "Could not generate flashcards",
              message: res.error.message,
              color: "red",
            });
            return;
          }

          // Offline fallback
          if (!consumeAiRequest("flashcards")) {
            deleteFlashcardSet(tempId);
            return;
          }
          await delay(650);
          deleteFlashcardSet(tempId);
          const created = createFlashcardSet({
            title,
            source: "document",
            sourceName,
            difficulty: difficultySnapshot,
            count: countSnapshot,
          });
          notifications.show({
            title: "Flashcards ready",
            message: `Created ${created.cards.length} cards for “${created.title}”.`,
            color: "teal",
          });
        } catch (err) {
          deleteFlashcardSet(tempId);
          notifications.show({
            title: "Could not generate flashcards",
            message: err instanceof Error ? err.message : "Unexpected error while generating flashcards.",
            color: "red",
          });
        }
      })();
      return;
    }

    void (async () => {
      await delay(650);
      deleteFlashcardSet(tempId);
      const created = createFlashcardSet({
        title,
        source: "document",
        sourceName,
        difficulty: difficultySnapshot,
        count: countSnapshot,
      });
      notifications.show({
        title: "Flashcards ready",
        message: `Created ${created.cards.length} cards for “${created.title}”.`,
        color: "teal",
      });
    })();
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    renameFlashcardSet(renameTarget.id, renameValue);
    setRenameTarget(null);
    notifications.show({ title: "Renamed", message: "Set title updated.", color: "teal" });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredSets = sets.filter((s) => !q || s.title.toLowerCase().includes(q));

  return (
    <Stack gap={24}>
      <Group justify="space-between" align="center" gap="md" wrap="wrap">
        <Group gap="sm" align="center">
          <Text fw={600} fz={18} lts="-0.02em">
            Flashcards
          </Text>
          <span className={classes.countBadge}>{sets.length}</span>
        </Group>

        <Group gap="sm" wrap="wrap">
          <TextInput
            w={{ base: "100%", xs: 240 }}
            placeholder="Search sets…"
            leftSection={<IconSearch size={15} />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
          />
          <Button
            color="brand"
            leftSection={<IconPlus size={16} />}
            className={classes.newPrimary}
            onClick={newModalHandlers.open}
          >
            New Set
          </Button>
        </Group>
      </Group>

      {filteredSets.length === 0 ? (
        sets.length === 0 ? (
          <Stack align="center" gap="sm" py={40}>
            <EmptyIllustration src="/55024598_9264826.svg" alt="No flashcard sets" />
            <Text fw={600} fz={16} mt={4}>
              No flashcard sets
            </Text>
            <Button
              mt={6}
              color="brand"
              leftSection={<IconPlus size={15} />}
              onClick={newModalHandlers.open}
            >
              New Set
            </Button>
          </Stack>
        ) : (
          <EmptyState
            py={56}
            icon={<IconCards size={28} />}
            variant="light"
            title="No matching sets"
            description="Try a different search term or create a new set."
          >
            <EmptyState.Actions>
              <Button
                color="brand"
                leftSection={<IconPlus size={15} />}
                onClick={newModalHandlers.open}
              >
                New Set
              </Button>
            </EmptyState.Actions>
          </EmptyState>
        )
      ) : (
        <Stack gap={10}>
          {filteredSets.map((set) => {
            const isProcessing = set.status === "processing";
            const knownCount = set.cards.filter((c) => c.status === "known").length;
            const masteryPct = percent(knownCount, set.cards.length);
            const masteryLabel =
              masteryPct === 100
                ? "100% mastered"
                : `${knownCount} / ${set.cards.length}`;

            const glow = !isProcessing && isHighlighted(set.title, set.sourceName);
            const rowContent = (
              <Group gap="md" wrap="nowrap">
                <span className={classes.keycap}>
                  {isProcessing ? (
                    <Loader size={16} color="brand" />
                  ) : (
                    <IconCards size={17} stroke={1.75} />
                  )}
                </span>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <Text fw={600} fz={14} truncate>
                    {set.title}
                  </Text>

                  <Text fz={12} c="dimmed" truncate mt={2}>
                    {isProcessing
                      ? `Generating ${set.targetCount ? `${set.targetCount} ` : ""}cards…`
                      : `${set.cards.length} cards · ${set.createdAt}`}
                  </Text>
                </div>
              </Group>
            );

            return (
              <div
                key={set.id}
                className={`${classes.setRow}${isProcessing ? ` ${classes.processingRow}` : ""}${glow ? " edunexa-glow" : ""}`}
                data-highlighted={glow ? "true" : undefined}
              >
                {isProcessing ? (
                  <div style={{ flex: 1, minWidth: 0 }}>{rowContent}</div>
                ) : (
                  <Link
                    href={`/flashcards/${set.id}/study`}
                    style={{ flex: 1, minWidth: 0, display: "block" }}
                  >
                    {rowContent}
                  </Link>
                )}

                <Group gap="sm" align="center" wrap="nowrap" style={{ flexShrink: 0 }}>
                  {isProcessing ? (
                    <span className={classes.processingPill}>
                      <Loader size={11} color="brand" />
                      <span>Generating…</span>
                    </span>
                  ) : (
                    <>
                      <Text fz={12} c="dimmed" ff="monospace" visibleFrom="xs">
                        {masteryLabel}
                      </Text>
                      <Link href={`/flashcards/${set.id}/study`} className={classes.studyBtn}>
                        <span>Study</span>
                        <IconArrowRight size={13} />
                      </Link>

                      <Menu position="bottom-end" width={160} shadow="md">
                        <Menu.Target>
                          <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Set options">
                            <IconDots size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconInfoCircle size={14} />}
                            onClick={() => setDetailsTarget(set)}
                          >
                            Details
                          </Menu.Item>
                          <Menu.Item
                            leftSection={<IconPencil size={14} />}
                            onClick={() => {
                              setRenameTarget(set);
                              setRenameValue(set.title);
                            }}
                          >
                            Rename
                          </Menu.Item>
                          <Menu.Divider />
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={14} />}
                            onClick={() => {
                              deleteFlashcardSet(set.id);
                              if (detailsTarget?.id === set.id) setDetailsTarget(null);
                              notifications.show({
                                title: "Set deleted",
                                message: `Removed “${set.title}”.`,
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

      {/* New Flashcard Set Modal */}
      <Modal
        opened={newModalOpened}
        onClose={() => {
          setDocPickerOpen(false);
          newModalHandlers.close();
        }}
        withCloseButton={false}
        padding={0}
        size={440}
        radius={16}
        centered
        overlayProps={{ backgroundOpacity: 0.25, blur: 2, color: "#0F172A" }}
        classNames={{ content: classes.modalContent }}
      >
        <div className={classes.modalHeader}>
          <Text fw={600} fz={15} lts="-0.02em">
            New Flashcard Set
          </Text>
          <UnstyledButton
            className={classes.modalCloseBtn}
            onClick={() => {
              setDocPickerOpen(false);
              newModalHandlers.close();
            }}
            aria-label="Close modal"
          >
            <IconX size={16} stroke={1.75} />
          </UnstyledButton>
        </div>

        <form
          onSubmit={handleGenerate}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              if (selectedDocIds.length > 0 && topicName.trim()) {
                e.preventDefault();
                handleGenerate(e);
              }
            }
          }}
        >
          <Stack gap={16} className={classes.modalBody}>
            <div>
              <Text fz={12.5} fw={500} mb={6}>
                Topic name{" "}
                <Text component="span" c="#F43F5E">
                  *
                </Text>
              </Text>
              <TextInput
                placeholder="e.g. Deadlocks & Concurrency"
                value={topicName}
                onChange={(e) => setTopicName(e.currentTarget.value)}
                classNames={{ input: classes.fieldInput }}
                required
                data-autofocus
              />
            </div>

            <div>
              <Text fz={12.5} fw={500} mb={6}>
                Select document
              </Text>

              <Popover
                opened={docPickerOpen}
                onChange={setDocPickerOpen}
                width="target"
                position="bottom-start"
                shadow="md"
                radius="md"
              >
                <Popover.Target>
                  <div
                    role="button"
                    tabIndex={0}
                    className={classes.docTrigger}
                    data-open={docPickerOpen || undefined}
                    onClick={() => setDocPickerOpen((o) => !o)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDocPickerOpen((o) => !o);
                      }
                    }}
                  >
                    <Group gap={6} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                      {selectedDocIds.length === 0 ? (
                        <Text fz={13} c="#94A3B8" truncate>
                          Choose documents...
                        </Text>
                      ) : (
                        <>
                          {(() => {
                            const firstDoc = docs.find((d) => d.id === selectedDocIds[0]);
                            if (!firstDoc) return null;
                            return (
                              <span className={classes.docChip}>
                                <span className={classes.docChipText}>{firstDoc.name}</span>
                                <button
                                  type="button"
                                  className={classes.docChipRemove}
                                  aria-label={`Remove ${firstDoc.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDocIds((prev) =>
                                      prev.filter((id) => id !== firstDoc.id),
                                    );
                                  }}
                                >
                                  <IconX size={12} stroke={2} />
                                </button>
                              </span>
                            );
                          })()}
                          {selectedDocIds.length > 1 && (
                            <span className={classes.moreBadge}>
                              +{selectedDocIds.length - 1} more
                            </span>
                          )}
                        </>
                      )}
                    </Group>
                    <IconSelector size={14} color="#94A3B8" style={{ flexShrink: 0 }} />
                  </div>
                </Popover.Target>

                <Popover.Dropdown p={6}>
                  {docs.length === 0 ? (
                    <Text fz="xs" c="dimmed" ta="center" py="sm">
                      No ready documents yet.
                    </Text>
                  ) : (
                    <ScrollArea.Autosize mah={200} scrollbarSize={5}>
                      <Stack gap={2}>
                        {docs.map((doc) => {
                          const isSelected = selectedDocIds.includes(doc.id);
                          return (
                            <UnstyledButton
                              key={doc.id}
                              type="button"
                              className={classes.docOption}
                              data-selected={isSelected || undefined}
                              onClick={() => {
                                setSelectedDocIds((prev) =>
                                  prev.includes(doc.id)
                                    ? prev.filter((id) => id !== doc.id)
                                    : [...prev, doc.id],
                                );
                              }}
                            >
                              <Text fz={12.5} truncate style={{ flex: 1, minWidth: 0 }}>
                                {doc.name}
                              </Text>
                              {isSelected && (
                                <IconCheck size={14} stroke={2.25} color="#4F46E5" style={{ flexShrink: 0 }} />
                              )}
                            </UnstyledButton>
                          );
                        })}
                      </Stack>
                    </ScrollArea.Autosize>
                  )}
                </Popover.Dropdown>
              </Popover>
            </div>

            <div>
              <Group justify="space-between" align="center" mb={10}>
                <Text fz={12.5} fw={500}>
                  Number of cards
                </Text>
                <span className={classes.cardCountPill}>{cardCount} cards</span>
              </Group>
              <Slider
                min={5}
                max={30}
                step={1}
                size={4}
                color="brand"
                value={cardCount}
                onChange={setCardCount}
                classNames={{
                  track: classes.sliderTrack,
                  thumb: classes.sliderThumb,
                }}
              />
              <Group justify="space-between" mt={6}>
                <Text fz={11} ff="monospace" c="#94A3B8">
                  5
                </Text>
                <Text fz={11} ff="monospace" c="#94A3B8">
                  30
                </Text>
              </Group>
            </div>

            <div>
              <Text fz={12.5} fw={500} mb={6}>
                Difficulty
              </Text>
              <SegmentedControl
                fullWidth
                withItemsBorders={false}
                value={difficulty}
                onChange={(v) => setDifficulty(v as Difficulty)}
                classNames={segmentedClassNames}
                data={[
                  { label: "Easy", value: "easy" },
                  { label: "Medium", value: "medium" },
                  { label: "Hard", value: "hard" },
                ]}
              />
            </div>
          </Stack>

          <div className={classes.modalFooter}>
            <UnstyledButton
              type="button"
              className={classes.cancelBtn}
              onClick={() => {
                setDocPickerOpen(false);
                newModalHandlers.close();
              }}
            >
              Cancel
            </UnstyledButton>
            <UnstyledButton
              type="submit"
              className={classes.submitBtn}
              disabled={selectedDocIds.length === 0 || !topicName.trim()}
            >
              <IconSparkles size={14} stroke={1.75} />
              <span>Generate flashcards</span>
              {selectedDocIds.length > 0 && topicName.trim() && (
                <span className={classes.shortcutHint}>⌘↵</span>
              )}
            </UnstyledButton>
          </div>
        </form>
      </Modal>

      {/* Flashcard Set Details Modal */}
      <Modal
        opened={Boolean(detailsTarget)}
        onClose={() => setDetailsTarget(null)}
        title="Flashcard set details"
        centered
        size="md"
        radius="lg"
      >
        {detailsTarget && (() => {
          const known = detailsTarget.cards.filter((c) => c.status === "known").length;
          const pct = percent(known, detailsTarget.cards.length);
          const sources = detailsTarget.sourceName
            ? detailsTarget.sourceName
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
          const diffColor =
            detailsTarget.difficulty === "easy"
              ? "teal"
              : detailsTarget.difficulty === "hard"
                ? "red"
                : "brand";
          return (
            <Stack gap="md">
              <Group gap="sm" wrap="nowrap">
                <span className={classes.keycap}>
                  <IconCards size={17} stroke={1.75} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <Text fz={14.5} fw={600} style={{ wordBreak: "break-word" }}>
                    {detailsTarget.title}
                  </Text>
                  <Text fz={12} c="dimmed">
                    {detailsTarget.cards.length} cards · {detailsTarget.createdAt}
                  </Text>
                </div>
              </Group>

              <Divider />

              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Difficulty
                  </Text>
                  <Badge size="sm" variant="light" color={diffColor} tt="capitalize">
                    {detailsTarget.difficulty}
                  </Badge>
                </Group>
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Mastery
                  </Text>
                  <Text fz={12.5} fw={500} ff="monospace">
                    {known} / {detailsTarget.cards.length} ({pct}%)
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={12.5} c="dimmed">
                    Created
                  </Text>
                  <Text fz={12.5} fw={500} ff="monospace">
                    {detailsTarget.createdAt}
                  </Text>
                </Group>
                <div>
                  <Text fz={12.5} c="dimmed" mb={6}>
                    Sources
                  </Text>
                  {sources.length > 0 ? (
                    <Stack gap={6}>
                      {sources.map((src, idx) => (
                        <Text
                          key={`${src}-${idx}`}
                          fz={12.5}
                          fw={500}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 8,
                            border: "1px solid var(--app-border)",
                            background: "var(--app-surface-subtle)",
                            wordBreak: "break-word",
                          }}
                        >
                          {src}
                        </Text>
                      ))}
                    </Stack>
                  ) : (
                    <Text fz={12.5} c="dimmed" ff="monospace">
                      {detailsTarget.source === "topic"
                        ? "Topic prompt"
                        : detailsTarget.source === "text"
                          ? "Pasted text"
                          : "—"}
                    </Text>
                  )}
                </div>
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
                    setRenameValue(target.title);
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

      {/* Rename Set Modal */}
      <Modal
        opened={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename flashcard set"
        size="sm"
      >
        <form onSubmit={handleRenameSubmit}>
          <Stack gap="md">
            <TextInput
              label="Set title"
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
