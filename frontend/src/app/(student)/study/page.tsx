"use client";

import { Group, SimpleGrid, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { IconArrowRight, IconBrain, IconCards, IconNotes } from "@tabler/icons-react";
import Link from "next/link";
import { useWorkspace } from "@/stores/workspace";

export default function StudyHubPage() {
  const flashcardCount = useWorkspace((s) => s.flashcardSets.length);
  const noteCount = useWorkspace((s) => s.notes.length);
  const quizCount = useWorkspace((s) => s.quizzes.length);

  const tools = [
    {
      title: "Flashcards",
      description: "Active-recall card decks from your documents",
      count: `${flashcardCount} ${flashcardCount === 1 ? "set" : "sets"}`,
      href: "/flashcards",
      icon: IconCards,
    },
    {
      title: "Magic Notes",
      description: "Structured concise and detailed study notes",
      count: `${noteCount} ${noteCount === 1 ? "note" : "notes"}`,
      href: "/notes",
      icon: IconNotes,
    },
    {
      title: "Quizzes",
      description: "Practice MCQs with explanations and review",
      count: `${quizCount} ${quizCount === 1 ? "quiz" : "quizzes"}`,
      href: "/quizzes",
      icon: IconBrain,
    },
  ];

  return (
    <Stack gap="lg">
      <div>
        <Title order={2} fz={22} fw={700} style={{ letterSpacing: "-0.02em" }}>
          Study
        </Title>
        <Text fz={13.5} c="dimmed" mt={2}>
          Choose a study tool to continue learning.
        </Text>
      </div>

      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
        {tools.map((item) => {
          const Icon = item.icon;
          return (
            <UnstyledButton
              key={item.href}
              component={Link}
              href={item.href}
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 16,
                padding: 18,
                borderRadius: 14,
                background: "var(--app-surface)",
                border: "1px solid var(--app-border)",
                minHeight: 132,
              }}
            >
              <Group justify="space-between" align="center" wrap="nowrap">
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "var(--app-surface-subtle)",
                    border: "1px solid var(--app-border)",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <Icon size={20} stroke={1.75} />
                </span>
                <IconArrowRight size={16} style={{ opacity: 0.45 }} />
              </Group>

              <div>
                <Group justify="space-between" align="baseline" gap="xs" mb={4}>
                  <Text fz={15} fw={600}>
                    {item.title}
                  </Text>
                  <Text fz={12} c="dimmed" ff="monospace">
                    {item.count}
                  </Text>
                </Group>
                <Text fz={12.5} c="dimmed" lh={1.45}>
                  {item.description}
                </Text>
              </div>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
    </Stack>
  );
}
