"use client";

import {
  Box,
  Divider,
  EmptyState,
  Group,
  RingProgress,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCards, IconHelpHexagon, IconRefresh } from "@tabler/icons-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { percent } from "@/lib/format";
import { createFlashcardSetFromCards, useWorkspace } from "@/stores/workspace";
import classes from "./QuizResultView.module.css";

const letters = ["A", "B", "C", "D"] as const;

export function QuizResultView() {
  const params = useParams<{ quizId: string }>();
  const router = useRouter();
  const quizzes = useWorkspace((s) => s.quizzes);
  const quiz = quizzes.find((q) => q.id === params.quizId) ?? quizzes[1] ?? quizzes[0];

  if (!quiz) {
    return (
      <EmptyState
        py={56}
        icon={<IconHelpHexagon size={30} />}
        variant="light"
        title="Quiz result unavailable"
        description="Take a quiz first to inspect your score and explanations."
      />
    );
  }

  const attempt = quiz.attempts[0] ?? {
    id: "preview",
    quizId: quiz.id,
    takenAt: "Today",
    answers: quiz.questions.map((q) => q.correctIndex),
    score: quiz.questions.length,
    total: quiz.questions.length,
  };

  const pct = percent(attempt.score, attempt.total);
  const missedQuestions = quiz.questions.filter(
    (q, idx) => attempt.answers[idx] !== q.correctIndex,
  );

  const handleMakeFlashcards = () => {
    const sourceQuestions = missedQuestions.length > 0 ? missedQuestions : quiz.questions;
    const set = createFlashcardSetFromCards(
      `${quiz.title} — Review`,
      sourceQuestions.map((q) => ({
        question: q.prompt,
        answer: `${q.options[q.correctIndex]} — ${q.explanation}`,
        status: "review" as const,
      })),
    );
    notifications.show({
      title: "Flashcard set created",
      message: `Created ${set.cards.length} review card(s) from “${quiz.title}”.`,
      color: "teal",
    });
    router.push(`/flashcards/${set.id}/study`);
  };

  return (
    <Stack gap="xl">
      {/* Streamlined Top Header (no duplicate back link) */}
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <Text fw={600} fz={18} lts="-0.02em">
          Result · {quiz.title}
        </Text>

        <Group gap={8}>
          <Link href={`/quizzes/${quiz.id}/take`} className={classes.keycapBtn}>
            <IconRefresh size={13.5} stroke={1.75} />
            <span>Retake</span>
          </Link>
          <Link href="/quizzes" className={classes.primaryBtn}>
            Back to quizzes
          </Link>
        </Group>
      </Group>

      {/* 32% Left Summary Rail / 68% Right Breakdown Feed */}
      <div className={classes.splitGrid}>
        {/* Left: Score Summary Rail */}
        <div className={classes.summaryRail}>
          <Stack align="center" gap="md">
            <RingProgress
              size={120}
              thickness={6}
              roundCaps
              rootColor="var(--app-border)"
              sections={[{ value: pct, color: "#4F46E5" }]}
              label={
                <Stack gap={2} align="center">
                  <Text fw={600} fz={22} lh={1.1} lts="-0.02em" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {attempt.score} / {attempt.total}
                  </Text>
                  <Text fz={11.5} ff="monospace" c="dimmed">
                    {pct}% correct
                  </Text>
                </Stack>
              }
            />

            <Text fw={600} fz={15} lts="-0.02em">
              {pct >= 80 ? "Great work!" : pct >= 60 ? "Good progress!" : "Keep practising!"}
            </Text>

            <UnstyledButton className={classes.mistakeBtn} onClick={handleMakeFlashcards}>
              <IconCards size={15} stroke={1.75} color="#4F46E5" />
              <span>Make flashcards from mistakes</span>
            </UnstyledButton>

            {quiz.attempts.length > 0 && (
              <Box w="100%" pt={4}>
                <Divider mb="md" />
                <Text fz={11} fw={600} tt="uppercase" lts="0.06em" c="#94A3B8" mb={10}>
                  Attempt history
                </Text>
                <Stack gap={8}>
                  {quiz.attempts.map((att) => (
                    <Group key={att.id} justify="space-between" align="center">
                      <Text fz={12.5} c="dimmed">
                        {att.takenAt}
                      </Text>
                      <span className={classes.historyPill}>
                        {att.score} / {att.total}
                      </span>
                    </Group>
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        </div>

        {/* Right: Question Breakdown Feed */}
        <Stack gap={12}>
          {quiz.questions.map((q, idx) => {
            const chosen = attempt.answers[idx];
            const isCorrect = chosen === q.correctIndex;

            return (
              <div key={q.id} className={isCorrect ? classes.correctRow : classes.incorrectCard}>
                <Stack gap={10}>
                  <Group justify="space-between" align="flex-start" wrap="nowrap" gap="md">
                    <Text fw={500} fz={13.5} lh={1.45}>
                      Q{idx + 1}. {q.prompt}
                    </Text>

                    <Group gap={6} wrap="nowrap" style={{ flexShrink: 0, paddingTop: 2 }}>
                      <Box className={classes.dot} bg={isCorrect ? "#10B981" : "#F43F5E"} />
                      <Text fz={12} fw={500} c={isCorrect ? "dimmed" : "#E11D48"}>
                        {isCorrect ? "Correct" : "Incorrect"}
                      </Text>
                    </Group>
                  </Group>

                  {isCorrect ? (
                    <Text fz={12.5} c="dimmed">
                      Your answer:{" "}
                      <Text component="span" fw={500} c="var(--mantine-color-text)">
                        {q.options[q.correctIndex]}
                      </Text>
                    </Text>
                  ) : (
                    <Stack gap={8} mt={2}>
                      <div className={classes.wrongAnswerRow}>
                        <Group justify="space-between" align="center" gap="sm" wrap="nowrap">
                          <Group gap={10} wrap="nowrap" style={{ minWidth: 0 }}>
                            <span className={classes.wrongBadge}>
                              {chosen !== null && chosen !== undefined ? letters[chosen] : "–"}
                            </span>
                            <Text fz={13} fw={500}>
                              {chosen !== null && chosen !== undefined
                                ? q.options[chosen]
                                : "Not answered"}
                            </Text>
                          </Group>
                          <Text fz={11.5} ff="monospace" c="#E11D48" style={{ flexShrink: 0 }}>
                            Your answer
                          </Text>
                        </Group>
                      </div>

                      <div className={classes.correctAnswerRow}>
                        <Group justify="space-between" align="center" gap="sm" wrap="nowrap">
                          <Group gap={10} wrap="nowrap" style={{ minWidth: 0 }}>
                            <span className={classes.correctBadge}>{letters[q.correctIndex]}</span>
                            <Text fz={13} fw={500}>
                              {q.options[q.correctIndex]}
                            </Text>
                          </Group>
                          <Text fz={11.5} ff="monospace" c="#047857" style={{ flexShrink: 0 }}>
                            Correct answer
                          </Text>
                        </Group>
                      </div>

                      <div className={classes.explanationBox}>
                        <Text component="span" fw={600} c="var(--mantine-color-text)">
                          Explanation:
                        </Text>{" "}
                        {q.explanation}
                      </div>
                    </Stack>
                  )}
                </Stack>
              </div>
            );
          })}
        </Stack>
      </div>
    </Stack>
  );
}
