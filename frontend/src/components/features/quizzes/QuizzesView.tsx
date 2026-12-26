"use client";

import {
  ActionIcon,
  Button,
  EmptyState,
  Group,
  Loader,
  Menu,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconBrain,
  IconDots,
  IconFileText,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyIllustration } from "@/components/common/EmptyIllustration";
import { useHighlightItem } from "@/hooks/useHighlightItem";
import { hasAuthToken } from "@/lib/api-client";
import { delay } from "@/lib/mock-api";
import { generateQuizApi } from "@/services/workspace.service";
import { consumeAiRequest, refreshUsageFromBackend } from "@/stores/session";
import {
  addPendingQuiz,
  createQuiz,
  deleteQuiz,
  renameQuiz,
  replaceQuiz,
  useWorkspace,
} from "@/stores/workspace";
import type { Difficulty, Quiz } from "@/types";
import classes from "./QuizzesView.module.css";

export function QuizzesView() {
  const quizzes = useWorkspace((s) => s.quizzes);
  const docs = useWorkspace((s) => s.documents.filter((d) => d.status === "ready"));

  const { isHighlighted } = useHighlightItem();
  const [searchQuery, setSearchQuery] = useState("");
  const [newModalOpened, newModalHandlers] = useDisclosure(false);
  const [selectedDocName, setSelectedDocName] = useState<string | null>(null);
  const [questionCount, setQuestionCount] = useState("10");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");

  const [renameTarget, setRenameTarget] = useState<Quiz | null>(null);
  const [renameValue, setRenameValue] = useState("");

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
    const title = docNameSnapshot.replace(/\.[^.]+$/, "").replace(/_/g, " ");
    const countSnapshot = Number(questionCount);
    const difficultySnapshot = difficulty;

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const matchedDoc = docs.find((d) => d.name === docNameSnapshot);
    const docUuid = matchedDoc && uuidRe.test(matchedDoc.id) ? matchedDoc.id : null;

    const tempId = addPendingQuiz({
      title,
      source: docNameSnapshot,
      difficulty: difficultySnapshot,
      targetCount: countSnapshot,
    });

    setSelectedDocName(null);
    newModalHandlers.close();

    void (async () => {
      if (hasAuthToken()) {
        const res = await generateQuizApi({
          title,
          source: docUuid ? "document" : "topic",
          topic: title,
          ...(docUuid ? { document_ids: [docUuid] } : {}),
          difficulty: difficultySnapshot,
          count: countSnapshot,
        });

        if (res.ok) {
          replaceQuiz(tempId, res.data);
          void refreshUsageFromBackend();
          notifications.show({
            title: "Quiz ready",
            message: `Generated ${res.data.questions.length} questions for “${res.data.title}”.`,
            color: "teal",
          });
          return;
        }

        if (res.error.status !== 0) {
          deleteQuiz(tempId);
          notifications.show({
            title: "Could not generate quiz",
            message: res.error.message,
            color: "red",
          });
          return;
        }
      }

      await delay(650);
      deleteQuiz(tempId);
      const quiz = createQuiz({
        title,
        source: docNameSnapshot,
        count: countSnapshot,
        difficulty: difficultySnapshot,
      });
      notifications.show({
        title: "Quiz ready",
        message: `Generated ${quiz.questions.length} questions for “${quiz.title}”.`,
        color: "teal",
      });
    })();
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    renameQuiz(renameTarget.id, renameValue);
    setRenameTarget(null);
    notifications.show({ title: "Renamed", message: "Quiz title updated.", color: "teal" });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredQuizzes = quizzes.filter(
    (item) =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.source.toLowerCase().includes(q),
  );

  return (
    <Stack gap={24}>
      <Group justify="space-between" align="center" gap="md" wrap="wrap">
        <Group gap="sm" align="center">
          <Text fw={600} fz={18} lts="-0.02em">
            Quizzes
          </Text>
          <span className={classes.countBadge}>{quizzes.length}</span>
        </Group>

        <Group gap="sm" wrap="wrap">
          <TextInput
            w={{ base: "100%", xs: 240 }}
            placeholder="Search quizzes…"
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
            New Quiz
          </Button>
        </Group>
      </Group>

      {filteredQuizzes.length === 0 ? (
        quizzes.length === 0 ? (
          <Stack align="center" gap="sm" py={40}>
            <EmptyIllustration src="/empty%20quiz.svg" alt="No quizzes" />
            <Text fw={600} fz={16} mt={4}>
              No quizzes
            </Text>
            <Button
              mt={6}
              color="brand"
              leftSection={<IconPlus size={15} />}
              onClick={newModalHandlers.open}
            >
              New Quiz
            </Button>
          </Stack>
        ) : (
          <EmptyState
            py={56}
            icon={<IconBrain size={28} />}
            variant="light"
            title="No matching quizzes"
            description="Try a different search term or create a new quiz."
          >
            <EmptyState.Actions>
              <Button
                color="brand"
                leftSection={<IconPlus size={15} />}
                onClick={newModalHandlers.open}
              >
                New Quiz
              </Button>
            </EmptyState.Actions>
          </EmptyState>
        )
      ) : (
        <Stack gap={10}>
          {filteredQuizzes.map((quiz) => {
            const isProcessing = quiz.status === "processing";
            const total = quiz.questions.length;
            const best = quiz.attempts.reduce((m, a) => Math.max(m, a.score), -1);
            const last = quiz.attempts[0];

            const glow = isHighlighted(quiz.title, quiz.source);

            return (
              <div
                key={quiz.id}
                className={`${classes.quizRow}${isProcessing ? ` ${classes.processingRow}` : ""}${glow ? " edunexa-glow" : ""}`}
                data-highlighted={glow ? "true" : undefined}
              >
                <Group gap="md" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
                  <span className={classes.quizKeycap}>
                    {isProcessing ? (
                      <Loader size={16} color="brand" />
                    ) : (
                      <IconBrain size={17} stroke={1.75} />
                    )}
                  </span>

                  <div style={{ minWidth: 0 }}>
                    <Text fz={14} fw={600} truncate>
                      {quiz.title}
                    </Text>
                    <Text fz={12} c="dimmed" ff="monospace">
                      {isProcessing
                        ? `Generating ${quiz.targetCount ? `${quiz.targetCount} ` : ""}questions…`
                        : `${total} questions · ${best >= 0 ? `Best ${best}/${total}` : "Not taken"}`}
                    </Text>
                  </div>
                </Group>

                <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
                  {isProcessing ? (
                    <span className={classes.processingPill}>
                      <Loader size={11} color="brand" />
                      Generating…
                    </span>
                  ) : (
                    <>
                      {last && (
                        <Text fz={12} c="dimmed" ff="monospace" visibleFrom="sm" mr={4}>
                          {last.takenAt}
                        </Text>
                      )}

                      {last ? (
                        <>
                          <Link href={`/quizzes/${quiz.id}/result`} className={classes.actionBtn}>
                            Review
                          </Link>
                          <Link href={`/quizzes/${quiz.id}/take`} className={classes.actionBtn}>
                            Retake
                          </Link>
                        </>
                      ) : (
                        <Button
                          component={Link}
                          href={`/quizzes/${quiz.id}/take`}
                          size="xs"
                          color="brand"
                          h={30}
                        >
                          Start
                        </Button>
                      )}

                      <Menu position="bottom-end" width={150} shadow="md">
                        <Menu.Target>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            size="sm"
                            aria-label="Quiz options"
                          >
                            <IconDots size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconPencil size={14} />}
                            onClick={() => {
                              setRenameTarget(quiz);
                              setRenameValue(quiz.title);
                            }}
                          >
                            Rename
                          </Menu.Item>
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={14} />}
                            onClick={() => {
                              deleteQuiz(quiz.id);
                              notifications.show({
                                title: "Quiz deleted",
                                message: `Removed “${quiz.title}”.`,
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

      {/* New Quiz Modal */}
      <Modal
        opened={newModalOpened}
        onClose={newModalHandlers.close}
        title="New Quiz"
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
                Number of questions
              </Text>
              <SegmentedControl
                fullWidth
                value={questionCount}
                onChange={setQuestionCount}
                classNames={segmentedClassNames}
                data={["5", "10", "15", "20"]}
              />
            </div>

            <div>
              <Text fz={13} fw={500} mb={6}>
                Difficulty
              </Text>
              <SegmentedControl
                fullWidth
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
                Generate quiz
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Rename Quiz Modal */}
      <Modal
        opened={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename quiz"
        size="sm"
      >
        <form onSubmit={handleRenameSubmit}>
          <Stack gap="md">
            <TextInput
              label="Quiz title"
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
