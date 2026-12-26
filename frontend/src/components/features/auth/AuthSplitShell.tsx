"use client";

import { Box, Group, List, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import { Logo } from "@/components/common/Logo";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import classes from "./AuthSplitShell.module.css";

const benefits = [
  "Flashcards, notes and quizzes from your own material",
  "Answers that show the source page",
  "Progress, streak and a calm interface",
];

export function AuthSplitShell({
  headline,
  children,
}: {
  headline: string;
  children: React.ReactNode;
}) {
  return (
    <div className={classes.root}>
      <aside className={classes.aside}>
        <Logo href="/" inverted />

        <Stack gap="lg" maw={440}>
          <Title order={1} fz={34} fw={800} lh={1.18} lts={-0.5} c="white">
            {headline}
          </Title>
          <List
            spacing="sm"
            center
            icon={
              <ThemeIcon size={22} radius="xl" color="brand" variant="filled">
                <IconCheck size={13} stroke={2.5} />
              </ThemeIcon>
            }
          >
            {benefits.map((b) => (
              <List.Item key={b}>
                <Text fz="md" c="#D9DCF2">
                  {b}
                </Text>
              </List.Item>
            ))}
          </List>
        </Stack>

        <Text fz="xs" c="#9AA1CC">
          Department of CSE · NUBTK, Khulna
        </Text>
      </aside>

      <section className={classes.panel}>
        <div className={classes.topBar}>
          <Box hiddenFrom="md">
            <Logo href="/" size="sm" />
          </Box>
          <Group ml="auto" gap="xs">
            <ThemeToggle />
          </Group>
        </div>

        <div className={classes.formWrap}>
          <div className={classes.formInner}>{children}</div>
        </div>
      </section>
    </div>
  );
}

export function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.64v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.9Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27a7.2 7.2 0 0 1 0-4.54V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11c.95-2.85 3.6-4.98 6.72-4.98Z"
      />
    </svg>
  );
}
