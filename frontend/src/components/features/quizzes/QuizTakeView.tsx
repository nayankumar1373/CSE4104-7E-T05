"use client";

import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Card,
  EmptyState,
  Group,
  Paper,
  Progress,
  Stack,
  Text,
  ThemeIcon,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconCheck, IconHelpHexagon } from "@tabler/icons-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { percent } from "@/lib/format";
import { submitQuizAttemptApi } from "@/services/workspace.service";
import { recordQuizAttemptResult, submitQuizAttempt, useWorkspace } from "@/stores/workspace";

const letters = ["A", "B", "C", "D"] as const;

export function QuizTakeView() {
  const params = useParams<{ quizId: string }>();
  const router = useRouter();
  const quizzes = useWorkspace((s) => s.quizzes);
  const quiz = quizzes.find((q) => q.id === params.quizId) ?? quizzes[0];

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    quiz ? quiz.questions.map(() => null) : [],
  );

  if (!quiz || quiz.questions.length === 0) {
    return (
      <Card>
        <EmptyState
          py={48}
          icon={<IconHelpHexagon size={30} />}
          variant="light"
          title="Quiz not found"
          description="Return to Quizzes to choose or generate a quiz."
        >
          <EmptyState.Actions>
            <Button component={Link} href="/quizzes">
              Back to quizzes
            </Button>
          </EmptyState.Actions>
        </EmptyState>
      </Card>
    );
  }

  const total = quiz.questions.length;
  const safeIndex = Math.min(index, total - 1);
  const question = quiz.questions[safeIndex];
  const selected = answers[safeIndex] ?? null;
  const isLast = safeIndex === total - 1;
  const answeredCount = answers.filter((a) => a !== null).length;

  const chooseOption = (optIdx: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[safeIndex] = optIdx;
      return next;
    });
  };

  const handleSubmit = async () => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (hasAuthToken() && uuidRe.test(quiz.id)) {
      const res = await submitQuizAttemptApi(quiz.id, answers);
      if (res.ok) {
        recordQuizAttemptResult(quiz.id, res.data.attempt, res.data.revealedQuestions);
        router.push(`/quizzes/${quiz.id}/result`);
        return;
      }
    }
    submitQuizAttempt(quiz.id, answers);
    router.push(`/quizzes/${quiz.id}/result`);
  };

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow={
          <Anchor component={Link} href="/quizzes" fz="xs" fw={700}>
            <Group gap={6} wrap="nowrap">
              <IconArrowLeft size={14} />
              <span>Quizzes</span>
            </Group>
          </Anchor>
        }
        title={`${quiz.title} · Quiz`}
        actions={
          <Group gap={6} wrap="wrap">
            {quiz.questions.map((q, i) => {
              const active = i === safeIndex;
              const done = answers[i] !== null;
              return (
                <ActionIcon
                  key={q.id}
                  size={30}
                  radius="md"
                  color={active || done ? "brand" : "gray"}
                  variant={active ? "filled" : done ? "light" : "default"}
                  onClick={() => setIndex(i)}
                  aria-label={`Go to question ${i + 1}`}
                >
                  <Text fz="xs" fw={700}>
                    {i + 1}
                  </Text>
                </ActionIcon>
              );
            })}
          </Group>
        }
      />

      <Card maw={780} w="100%" mx="auto" padding="xl">
        <Stack gap="lg">
          <div>
            <Group justify="space-between" mb={8}>
              <Text fz="xs" fw={700} c="dimmed">
                Question {safeIndex + 1} of {total}
              </Text>
              <Badge color="gray" variant="light">
                {question.difficulty[0].toUpperCase()}
                {question.difficulty.slice(1)}
              </Badge>
            </Group>
            <Progress value={percent(safeIndex + 1, total)} size="sm" radius="xl" />
          </div>

          <Title order={3} fz={{ base: 18, sm: 21 }} fw={800} lh={1.35}>
            {question.prompt}
          </Title>

          <Stack gap="sm">
            {question.options.map((opt, optIdx) => {
              const isSelected = selected === optIdx;
              return (
                <UnstyledButton key={optIdx} onClick={() => chooseOption(optIdx)} w="100%">
                  <Paper
                    withBorder
                    p="md"
                    radius="md"
                    style={{
                      borderColor: isSelected
                        ? "var(--mantine-color-brand-6)"
                        : "var(--app-border)",
                      borderWidth: isSelected ? 2 : 1,
                      background: isSelected
                        ? "var(--mantine-color-brand-0)"
                        : "var(--app-surface)",
                    }}
                  >
                    <Group gap="md" wrap="nowrap">
                      <ThemeIcon
                        size={30}
                        radius="xl"
                        color={isSelected ? "brand" : "gray"}
                        variant={isSelected ? "filled" : "light"}
                      >
                        <Text fz="xs" fw={800}>
                          {letters[optIdx]}
                        </Text>
                      </ThemeIcon>
                      <Text
                        fz="sm"
                        fw={isSelected ? 700 : 500}
                        c={isSelected ? "brand.9" : undefined}
                      >
                        {opt}
                      </Text>
                    </Group>
                  </Paper>
                </UnstyledButton>
              );
            })}
          </Stack>

          <Group justify="space-between" pt="xs">
            <Button
              variant="default"
              leftSection={<IconArrowLeft size={16} />}
              disabled={safeIndex === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              Previous
            </Button>

            <Group gap="xs">
              {!isLast && answeredCount === total && (
                <Button variant="light" color="teal" onClick={handleSubmit}>
                  Submit ({answeredCount}/{total})
                </Button>
              )}

              {isLast ? (
                <Button
                  color="brand"
                  rightSection={<IconCheck size={16} />}
                  onClick={handleSubmit}
                >
                  Submit quiz
                </Button>
              ) : (
                <Button
                  rightSection={<IconArrowRight size={16} />}
                  onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
                >
                  Next
                </Button>
              )}
            </Group>
          </Group>
        </Stack>
      </Card>
    </Stack>
  );
}
