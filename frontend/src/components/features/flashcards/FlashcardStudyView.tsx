"use client";

import {
  Box,
  Button,
  EmptyState,
  Group,
  Modal,
  Progress,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure, useHotkeys } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCards,
  IconCheck,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { percent } from "@/lib/format";
import {
  deleteFlashcard,
  editFlashcard,
  setCardStatus,
  useWorkspace,
} from "@/stores/workspace";
import classes from "./FlashcardStudyView.module.css";

function cleanQuestion(text: string): string {
  const stripped = text
    .replace(/^\((?:EASY|MEDIUM|HARD)\)\s*/i, "")
    .replace(/^Key concept #\d+\s+of\s+/i, "")
    .trim();
  return stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : text;
}

export function FlashcardStudyView() {
  const params = useParams<{ setId: string }>();
  const sets = useWorkspace((s) => s.flashcardSets);
  const set = sets.find((s) => s.id === params.setId) ?? sets[0];

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [editOpened, editHandlers] = useDisclosure(false);
  const [deleteOpened, deleteHandlers] = useDisclosure(false);
  const [draftQ, setDraftQ] = useState("");
  const [draftA, setDraftA] = useState("");

  const totalCards = set?.cards.length ?? 0;
  const safeIndex = Math.min(index, Math.max(0, totalCards - 1));

  const goTo = (nextIdx: number) => {
    setFlipped(false);
    setIndex(Math.max(0, Math.min(Math.max(0, totalCards - 1), nextIdx)));
  };

  useHotkeys([
    [
      "Space",
      (e) => {
        if (editOpened || deleteOpened || totalCards === 0) return;
        e.preventDefault();
        setFlipped((f) => !f);
      },
    ],
    [
      "ArrowLeft",
      () => {
        if (editOpened || deleteOpened || safeIndex === 0) return;
        goTo(safeIndex - 1);
      },
    ],
    [
      "ArrowRight",
      () => {
        if (editOpened || deleteOpened || safeIndex >= totalCards - 1) return;
        goTo(safeIndex + 1);
      },
    ],
  ]);

  if (!set || set.cards.length === 0) {
    return (
      <EmptyState
        py={56}
        icon={<IconCards size={30} />}
        variant="light"
        title="No cards in this set"
        description="Go back to Flashcards to generate or pick another set."
      >
        <EmptyState.Actions>
          <Button component={Link} href="/flashcards" leftSection={<IconArrowLeft size={16} />}>
            All sets
          </Button>
        </EmptyState.Actions>
      </EmptyState>
    );
  }

  const card = set.cards[safeIndex];
  const knownCount = set.cards.filter((c) => c.status === "known").length;
  const reviewCount = set.cards.filter((c) => c.status === "review").length;
  const progressPct = percent(safeIndex + 1, set.cards.length);

  const openEdit = () => {
    setDraftQ(cleanQuestion(card.question));
    setDraftA(card.answer);
    editHandlers.open();
  };

  const saveEdit = () => {
    if (!draftQ.trim() || !draftA.trim()) return;
    editFlashcard(set.id, card.id, { question: draftQ.trim(), answer: draftA.trim() });
    editHandlers.close();
    notifications.show({ title: "Card updated", message: "Saved your edits.", color: "teal" });
  };

  const confirmDelete = () => {
    deleteFlashcard(set.id, card.id);
    deleteHandlers.close();
    setFlipped(false);
    setIndex((prev) => Math.max(0, prev - 1));
    notifications.show({ title: "Card deleted", message: "Removed from set." });
  };

  const markStatus = (status: "known" | "review") => {
    setCardStatus(set.id, card.id, status);
    if (safeIndex < set.cards.length - 1) {
      goTo(safeIndex + 1);
    }
  };

  return (
    <Stack gap={0}>
      {/* Streamlined Top Header */}
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="md" className={classes.headerBar}>
        <Stack gap={4}>
          <Link href="/flashcards" className={classes.backLink}>
            <IconArrowLeft size={13} />
            <span>All sets</span>
          </Link>
          <Text fw={600} fz={17} lts="-0.02em">
            {set.title}
          </Text>
        </Stack>

        <Group gap={8}>
          <UnstyledButton className={classes.keycapBtn} onClick={openEdit}>
            <IconPencil size={13.5} stroke={1.75} />
            <span>Edit card</span>
          </UnstyledButton>
          <UnstyledButton className={classes.keycapBtn} onClick={deleteHandlers.open}>
            <IconTrash size={13.5} stroke={1.75} />
            <span>Delete</span>
          </UnstyledButton>
        </Group>
      </Group>

      {/* Focused 68% / 32% Split Layout */}
      <div className={classes.splitLayout}>
        {/* Left: Main Study Stage (68%) */}
        <div className={classes.mainStage}>
          <Stack gap="lg">
            {/* Slim Progress Header */}
            <div>
              <Group justify="space-between" mb={8}>
                <Text fz={12.5} ff="monospace" fw={500}>
                  Card {safeIndex + 1} of {set.cards.length}
                </Text>
                <Text fz={12} ff="monospace" c="dimmed">
                  Known: {knownCount} · Needs review: {reviewCount}
                </Text>
              </Group>
              <Progress value={progressPct} color="brand" size={3} radius="xl" bg="var(--app-hairline)" />
            </div>

            {/* Tactile Physical Index Card */}
            <div className={classes.scene}>
              <div
                role="button"
                tabIndex={0}
                aria-label={flipped ? "Flip card to question" : "Flip card to answer"}
                className={classes.card3d}
                data-flipped={flipped || undefined}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
              >
                {/* Front Face */}
                <div className={classes.face}>
                  <Group justify="space-between" align="center">
                    <Text fz={11} ff="monospace" fw={600} tt="uppercase" lts="0.06em" c="brand.6">
                      Question
                    </Text>
                    <span className={classes.diffBadge}>{set.difficulty}</span>
                  </Group>

                  <Text
                    fz={{ base: 19, sm: 22 }}
                    fw={600}
                    ta="center"
                    lh={1.4}
                    lts="-0.02em"
                    maw={560}
                    mx="auto"
                    my="md"
                  >
                    {cleanQuestion(card.question)}
                  </Text>

                  <Group justify="center" gap={6}>
                    <Text fz={12} c="#94A3B8">
                      Click card or press
                    </Text>
                    <span className={classes.spaceKey}>Space</span>
                    <Text fz={12} c="#94A3B8">
                      to flip
                    </Text>
                  </Group>
                </div>

                {/* Back Face */}
                <div className={`${classes.face} ${classes.back}`}>
                  <Group justify="space-between" align="center">
                    <Text fz={11} ff="monospace" fw={600} tt="uppercase" lts="0.06em" c="brand.6">
                      Answer
                    </Text>
                    <span className={classes.diffBadge}>{set.difficulty}</span>
                  </Group>

                  <Text
                    fz={{ base: 17, sm: 19 }}
                    fw={500}
                    ta="center"
                    lh={1.55}
                    maw={560}
                    mx="auto"
                    my="md"
                  >
                    {card.answer}
                  </Text>

                  <Group justify="center" gap={6}>
                    <Text fz={12} c="#94A3B8">
                      Click card or press
                    </Text>
                    <span className={classes.spaceKey}>Space</span>
                    <Text fz={12} c="#94A3B8">
                      for question
                    </Text>
                  </Group>
                </div>
              </div>
            </div>

            {/* Unified Study Controls Row */}
            <Group justify="space-between" align="center" wrap="wrap" gap="sm" pt={4}>
              <UnstyledButton
                className={classes.navBtn}
                disabled={safeIndex === 0}
                onClick={() => goTo(safeIndex - 1)}
              >
                <IconArrowLeft size={14} stroke={1.75} />
                <span>Previous</span>
              </UnstyledButton>

              <Group gap="sm">
                <UnstyledButton
                  className={classes.reviewBtn}
                  data-selected={card.status === "review" || undefined}
                  onClick={() => markStatus("review")}
                >
                  <Box className={classes.roseDot} />
                  <span>Needs review</span>
                </UnstyledButton>
                <UnstyledButton
                  className={classes.knowBtn}
                  onClick={() => markStatus("known")}
                >
                  <IconCheck size={15} stroke={2.25} color="#FFFFFF" />
                  <span>I know this</span>
                </UnstyledButton>
              </Group>

              <UnstyledButton
                className={classes.navBtn}
                disabled={safeIndex === set.cards.length - 1}
                onClick={() => goTo(safeIndex + 1)}
              >
                <span>Next</span>
                <IconArrowRight size={14} stroke={1.75} />
              </UnstyledButton>
            </Group>
          </Stack>
        </div>

        {/* Right: All Cards Deck Navigator (32%) */}
        <div className={classes.deckRail}>
          <Text fz={11.5} fw={600} tt="uppercase" lts="0.06em" c="#64748B" mb={12}>
            All cards
          </Text>

          <ScrollArea.Autosize mah={420} offsetScrollbars scrollbarSize={5}>
            <Stack gap={4} pr={4}>
              {set.cards.map((c, i) => {
                const active = i === safeIndex;
                return (
                  <UnstyledButton
                    key={c.id}
                    className={classes.cardRow}
                    data-active={active || undefined}
                    onClick={() => goTo(i)}
                  >
                    {c.status === "known" ? (
                      <IconCheck size={14} stroke={2.25} color="#10B981" style={{ flexShrink: 0 }} />
                    ) : c.status === "review" ? (
                      <Box
                        w={14}
                        style={{ display: "grid", placeItems: "center", flexShrink: 0 }}
                      >
                        <Box className={classes.roseDot} />
                      </Box>
                    ) : (
                      <span className={classes.unseenRing} />
                    )}

                    <Text fz={12.5} fw={active ? 500 : 400} truncate style={{ flex: 1, minWidth: 0 }}>
                      {i + 1}. {cleanQuestion(c.question)}
                    </Text>
                  </UnstyledButton>
                );
              })}
            </Stack>
          </ScrollArea.Autosize>
        </div>
      </div>

      {/* Edit card modal */}
      <Modal opened={editOpened} onClose={editHandlers.close} title="Edit flashcard" centered radius="lg">
        <Stack gap="sm">
          <Textarea
            label="Question"
            minRows={2}
            value={draftQ}
            onChange={(e) => setDraftQ(e.currentTarget.value)}
          />
          <Textarea
            label="Answer"
            minRows={3}
            value={draftA}
            onChange={(e) => setDraftA(e.currentTarget.value)}
          />
          <Group justify="flex-end" mt="xs">
            <Button variant="default" size="xs" onClick={editHandlers.close}>
              Cancel
            </Button>
            <Button size="xs" onClick={saveEdit}>
              Save card
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        opened={deleteOpened}
        onClose={deleteHandlers.close}
        title="Delete this card?"
        size="sm"
        centered
        radius="lg"
      >
        <Stack gap="md">
          <Text fz="sm" c="dimmed">
            This removes card {safeIndex + 1} from “{set.title}”.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" size="xs" onClick={deleteHandlers.close}>
              Cancel
            </Button>
            <Button color="red" size="xs" onClick={confirmDelete}>
              Delete card
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
