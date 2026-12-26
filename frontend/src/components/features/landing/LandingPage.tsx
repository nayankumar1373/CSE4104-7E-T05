"use client";

import {
  Badge,
  Box,
  Button,
  Card,
  Container,
  Group,
  List,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import {
  IconArrowRight,
  IconBrandYoutube,
  IconCards,
  IconCheck,
  IconFileText,
  IconNotes,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/common/Logo";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { formatBdt } from "@/lib/format";
import { plans as fallbackPlans } from "@/mock/accounts";
import { fetchPublicPlansApi } from "@/services/plans.service";
import { useSession } from "@/stores/session";
import type { Plan } from "@/types";
import classes from "./LandingPage.module.css";

const features = [
  { title: "Flashcards", description: "Flip, review and track.", icon: IconCards },
  { title: "Chat with PDF", description: "Answers with page citations.", icon: IconFileText },
  { title: "Chat with YouTube", description: "Summaries from lecture videos.", icon: IconBrandYoutube },
  { title: "Magic Notes", description: "Structured notes in seconds.", icon: IconNotes },
] as const;

const steps = [
  { num: 1, title: "Add material", description: "PDF, docs, slides or YouTube link." },
  { num: 2, title: "Pick a tool", description: "Cards, notes, quiz or chat." },
  { num: 3, title: "Track progress", description: "Daily goals and study streak." },
];

export function LandingPage() {
  const user = useSession((s) => s.user);
  const studentUser = user?.role === "student" ? user : null;
  const workspaceHref = studentUser ? "/dashboard" : "/register";
  const [plans, setPlans] = useState<Plan[]>(fallbackPlans);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicPlansApi().then((res) => {
      if (!cancelled && res.ok && res.data.length > 0) setPlans(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Box className={classes.page}>
      <div className={classes.heroWrap}>
        {/* Minimalist Top Navigation */}
        <header className={classes.header}>
          <Container size="xl" h="100%" px={{ base: "md", sm: "lg" }}>
            <Group h="100%" justify="space-between" align="center" gap={8} wrap="nowrap">
              <Box visibleFrom="xs" style={{ flexShrink: 0 }}>
                <Logo href="/" size="md" />
              </Box>
              <Box hiddenFrom="xs" style={{ flexShrink: 0 }}>
                <Logo href="/" size="sm" />
              </Box>

              <Group gap="xs" visibleFrom="md">
                <a href="#features" className={classes.navLink}>
                  Features
                </a>
                <a href="#how-it-works" className={classes.navLink}>
                  How it works
                </a>
                <a href="#plans" className={classes.navLink}>
                  Plans
                </a>
              </Group>

              <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
                <ThemeToggle size={34} />
                {studentUser ? (
                  <Link href="/dashboard" className={classes.pillPrimaryBtn}>
                    <Text component="span" fz="inherit" fw="inherit" visibleFrom="sm">
                      Open workspace
                    </Text>
                    <Text component="span" fz="inherit" fw="inherit" hiddenFrom="sm">
                      Workspace
                    </Text>
                    <IconArrowRight size={14} />
                  </Link>
                ) : (
                  <>
                    <Box visibleFrom="xs">
                      <Link href="/login" className={classes.pillOutlineBtn}>
                        Sign in
                      </Link>
                    </Box>
                    <Link href="/register" className={classes.pillPrimaryBtn}>
                      Get started
                    </Link>
                  </>
                )}
              </Group>
            </Group>
          </Container>
        </header>

        {/* Airy Full-Viewport Minimalist Hero */}
        <section className={classes.heroSection}>
          <Container size="xl" px={{ base: "md", sm: "lg" }} py={{ base: 24, md: 48 }} w="100%">
            <div className={classes.heroGrid}>
              <div className={classes.heroCopy}>
                <Title
                  order={1}
                  fz={{ base: 34, sm: 48, md: 56 }}
                  fw={700}
                  lh={1.08}
                  lts="-0.03em"
                  className={classes.heroTitle}
                >
                  Study Smarter
                  <br />
                  With{" "}
                  <Text component="span" inherit c="brand.6">
                    Your Own
                  </Text>
                  <br />
                  Course Material
                </Title>

                <Text fz={{ base: 14, sm: 15.5 }} c="dimmed" maw={420} lh={1.65}>
                  Turn lecture slides, PDFs, and YouTube videos into flashcards, structured notes,
                  and practice quizzes — all grounded in your own syllabus.
                </Text>

                <Link
                  href={workspaceHref}
                  className={classes.heroCtaBtn}
                >
                  <span>Let’s get started</span>
                  <IconArrowRight size={17} stroke={2} />
                </Link>
              </div>

              <div className={classes.heroVisualFrame}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/hero-study-island.jpg"
                  alt="Minimalist 3D study desk with open textbook, laptop, lamp and flashcards"
                  className={classes.heroVisual}
                />
              </div>
            </div>
          </Container>
        </section>
      </div>

      {/* Borderless Study tools grid */}
      <section id="features" className={classes.sectionDivider}>
        <Container size="xl" py={{ base: 64, md: 96 }}>
          <Stack gap={6} mb={48}>
            <Title order={2} fz={{ base: 24, sm: 30 }} fw={700} lts="-0.02em">
              Study tools
            </Title>
            <Text c="dimmed" fz="sm">
              Focused study tools in one calm workspace.
            </Text>
          </Stack>

          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing={40}>
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <Stack key={f.title} gap="sm" align="flex-start">
                  <span className={classes.toolIcon}>
                    <Icon size={20} stroke={1.75} />
                  </span>
                  <div>
                    <Text fw={600} fz={15}>
                      {f.title}
                    </Text>
                    <Text fz={13.5} c="dimmed" mt={4}>
                      {f.description}
                    </Text>
                  </div>
                </Stack>
              );
            })}
          </SimpleGrid>
        </Container>
      </section>

      {/* How it works */}
      <section id="how-it-works" className={classes.sectionDivider}>
        <Container size="xl" py={{ base: 64, md: 88 }}>
          <Stack gap={6} mb={40}>
            <Title order={2} fz={{ base: 24, sm: 30 }} fw={700} lts="-0.02em">
              How it works
            </Title>
          </Stack>

          <SimpleGrid cols={{ base: 1, md: 3 }} spacing={40}>
            {steps.map((step) => (
              <Group key={step.num} align="flex-start" gap="md" wrap="nowrap">
                <ThemeIcon size={32} radius="xl" color="brand" variant="light">
                  <Text fw={700} fz="xs">
                    {step.num}
                  </Text>
                </ThemeIcon>
                <div>
                  <Text fw={600} fz={15}>
                    {step.title}
                  </Text>
                  <Text fz={13.5} c="dimmed" mt={4}>
                    {step.description}
                  </Text>
                </div>
              </Group>
            ))}
          </SimpleGrid>
        </Container>
      </section>

      {/* Plans */}
      <section id="plans" className={classes.sectionDivider}>
        <Container size="md" py={{ base: 64, md: 88 }}>
          <Stack gap={6} mb={40}>
            <Title order={2} fz={{ base: 24, sm: 30 }} fw={700} lts="-0.02em">
              Plans
            </Title>
            <Text c="dimmed" fz="sm">
              Start free. Upgrade when you need more daily requests.
            </Text>
          </Stack>

          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
            {plans.map((plan) => {
              const isPro = plan.id === "pro";
              return (
                <Card
                  key={plan.id}
                  padding="xl"
                  className={isPro ? classes.planFeatured : undefined}
                >
                  <Stack gap="md" justify="space-between" h="100%">
                    <div>
                      <Group justify="space-between" align="center">
                        <Text fw={700} fz="lg">
                          {plan.name}
                        </Text>
                        {isPro && (
                          <Badge color="brand" variant="light">
                            Popular
                          </Badge>
                        )}
                      </Group>

                      <Group align="baseline" gap={6} mt="sm">
                        <Text fz={32} fw={800} lh={1}>
                          {formatBdt(plan.priceBdt)}
                        </Text>
                        <Text fz="sm" c="dimmed">
                          / month
                        </Text>
                      </Group>

                      <List
                        mt="lg"
                        spacing="xs"
                        center
                        icon={
                          <ThemeIcon size={18} radius="xl" color="gray" variant="light">
                            <IconCheck size={12} stroke={2.5} />
                          </ThemeIcon>
                        }
                      >
                        {plan.features.map((feat) => (
                          <List.Item key={feat}>
                            <Text fz="sm">{feat}</Text>
                          </List.Item>
                        ))}
                      </List>
                    </div>

                    <Button
                      component={Link}
                      href={studentUser ? "/plans" : "/register"}
                      color={isPro ? "brand" : "gray"}
                      variant={isPro ? "filled" : "default"}
                      fullWidth
                      mt="sm"
                    >
                      {isPro ? "Get Pro" : "Start free"}
                    </Button>
                  </Stack>
                </Card>
              );
            })}
          </SimpleGrid>
        </Container>
      </section>

      <footer className={classes.footer}>
        <Container size="xl" py="xl">
          <Group justify="space-between" wrap="wrap" gap="sm">
            <Logo href="/" size="sm" />
            <Text fz="xs" c="dimmed">
              © 2026 EduNexa AI · Built for university students
            </Text>
          </Group>
        </Container>
      </footer>
    </Box>
  );
}
