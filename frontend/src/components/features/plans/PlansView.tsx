"use client";

import { DotLottieReact } from "@lottiefiles/dotlottie-react";
import {
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  List,
  Progress,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { IconCheck, IconClock, IconCrown } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { formatBdt, percent } from "@/lib/format";
import { getPlan, plans as fallbackPlans } from "@/mock/accounts";
import { fetchPublicPlansApi, fetchStudentPaymentsApi } from "@/services/plans.service";
import { refreshUsageFromBackend, useSession } from "@/stores/session";
import type { Payment, Plan } from "@/types";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
let cachedPlans: Plan[] | null = null;
let cachedPayments: Payment[] | null = null;

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

export function PlansView() {
  const user = useSession((s) => s.user);
  const usage = useSession((s) => s.usage);
  const [plans, setPlans] = useState<Plan[] | null>(() => cachedPlans);
  const [payments, setPayments] = useState<Payment[]>(() => cachedPayments ?? []);
  const [loading, setLoading] = useState<boolean>(() => !cachedPlans);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [plansRes, payRes] = await Promise.all([
        fetchPublicPlansApi(),
        hasAuthToken()
          ? fetchStudentPaymentsApi()
          : Promise.resolve({ ok: false as const, error: { status: 0, code: "", message: "" } }),
        hasAuthToken() ? refreshUsageFromBackend() : Promise.resolve(),
      ]);
      if (cancelled) return;
      if (plansRes.ok && plansRes.data.length > 0) {
        cachedPlans = plansRes.data;
        setPlans(plansRes.data);
      } else if (!cachedPlans) {
        setPlans(fallbackPlans);
      }
      if (payRes.ok) {
        cachedPayments = payRes.data;
        setPayments(payRes.data);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedPlans = plans ?? [];
  const currentPlanId = user?.plan ?? "free";
  const currentPlan = resolvedPlans.find((p) => p.id === currentPlanId) ?? getPlan(currentPlanId);
  const isUnlimited = usage.limit >= 999_999;
  const left = Math.max(0, usage.limit - usage.used);

  const pendingPayment = payments.find((p) => p.status === "pending");

  // Tick 12h countdown every second while a pending payment exists
  useEffect(() => {
    if (!pendingPayment) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [pendingPayment]);

  const remainingMs = pendingPayment
    ? Math.max(0, (pendingPayment.submittedAt ?? now) + TWELVE_HOURS_MS - now)
    : 0;

  const usageRows = [
    { label: "Flashcards", used: usage.byFeature.flashcards, color: "brand" },
    { label: "PDF Chat", used: usage.byFeature.chat, color: "brand" },
    { label: "Quiz / Notes", used: usage.byFeature.quizNotes, color: "brand" },
    { label: "YouTube Chat", used: usage.byFeature.youtube, color: "yellow" },
  ];

  return (
    <Stack gap="lg">
      <PageHeader
        title="Plans & Usage"
        actions={
          loading ? (
            <Skeleton height={26} width={96} radius="xl" />
          ) : (
            <Badge size="lg" color={currentPlanId === "pro" ? "teal" : "gray"} variant="light">
              {isUnlimited ? "Tester plan" : `${currentPlan.name} plan`}
            </Badge>
          )
        }
      />

      {loading ? (
        <Grid gap="md" align="stretch">
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <Skeleton height={320} radius="md" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
            <Skeleton height={320} radius="md" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
            <Skeleton height={320} radius="md" />
          </Grid.Col>
        </Grid>
      ) : (
        <>
          {/* Sleeping panda + Waiting + H1 12-hour countdown */}
      {pendingPayment && currentPlanId !== "pro" && (
        <Stack align="center" gap={4} mt={-28} pb="xs">
          <Box w={260} h={190}>
            <DotLottieReact
              src="/Panda%20sleeping%20waiting%20lottie%20animation.lottie"
              loop
              autoplay
              style={{ width: "100%", height: "100%" }}
            />
          </Box>
          <Text fz="md" fw={600} c="dimmed" mt={-14}>
            Waiting
          </Text>
          <Title
            order={1}
            fz={{ base: 40, sm: 52 }}
            fw={800}
            ff="monospace"
            lh={1.1}
            lts="-0.02em"
          >
            {formatCountdown(remainingMs)}
          </Title>
        </Stack>
      )}

      {/* Usage + Free + Pro */}
      <Grid gap="md" align="stretch">
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card h="100%">
            <Stack justify="space-between" h="100%" gap="md">
              <div>
                <Group justify="space-between" mb="md">
                  <Text fw={700} fz="md">
                    Today’s usage
                  </Text>
                  <Text fz="xs" c="dimmed">
                    Resets at midnight
                  </Text>
                </Group>

                <Stack gap="sm">
                  {usageRows.map((row) => (
                    <div key={row.label}>
                      <Group justify="space-between" mb={4}>
                        <Text fz="xs" fw={500}>
                          {row.label}
                        </Text>
                        <Text fz="xs" fw={700}>
                          {usage.limit >= 999999 ? `${row.used} / ∞` : `${row.used}/${usage.limit}`}
                        </Text>
                      </Group>
                      <Progress
                        value={percent(row.used, usage.limit)}
                        color={row.color}
                        size="sm"
                        radius="xl"
                      />
                    </div>
                  ))}
                </Stack>
              </div>

              <div>
                <Divider mb="sm" />
                <Group justify="space-between">
                  <Text fw={700} fz="sm">
                    Total
                  </Text>
                  <Text fw={700} fz="sm">
                    {usage.limit >= 999999
                      ? `${usage.used} used today · Unlimited`
                      : `${usage.used} of ${usage.limit} used · ${left} left`}
                  </Text>
                </Group>
              </div>
            </Stack>
          </Card>
        </Grid.Col>

        {resolvedPlans.map((plan) => {
          const isPro = plan.id === "pro";
          const isCurrent = currentPlanId === plan.id;
          return (
            <Grid.Col key={plan.id} span={{ base: 12, sm: 6, lg: 4 }}>
              <Card
                h="100%"
                style={{
                  borderColor: isCurrent ? "var(--mantine-color-brand-6)" : undefined,
                  borderWidth: isCurrent ? 2 : 1,
                }}
              >
                <Stack justify="space-between" h="100%" gap="md">
                  <div>
                    <Group justify="space-between">
                      <Text fw={800} fz="lg">
                        {plan.name}
                      </Text>
                      {isCurrent && (
                        <Badge color="teal" variant="light">
                          Activated
                        </Badge>
                      )}
                    </Group>

                    <Group align="baseline" gap={6} mt="xs">
                      <Text fw={800} fz={32} lh={1}>
                        {formatBdt(plan.priceBdt)}
                      </Text>
                      <Text fz="sm" c="dimmed">
                        / month
                      </Text>
                    </Group>

                    <List
                      mt="md"
                      spacing="xs"
                      center
                      icon={
                        <ThemeIcon size={20} radius="xl" color="teal" variant="light">
                          <IconCheck size={12} stroke={2.5} />
                        </ThemeIcon>
                      }
                    >
                      {plan.features.map((f) => (
                        <List.Item key={f}>
                          <Text fz="sm">{f}</Text>
                        </List.Item>
                      ))}
                    </List>
                  </div>

                  {isCurrent ? (
                    <Button variant="default" fullWidth disabled>
                      Your current plan
                    </Button>
                  ) : isPro ? (
                    pendingPayment ? (
                      <Button
                        variant="light"
                        color="yellow"
                        fullWidth
                        disabled
                        leftSection={<IconClock size={16} />}
                      >
                        Pending verification
                      </Button>
                    ) : (
                      <Button
                        component={Link}
                        href="/plans/upgrade"
                        fullWidth
                        leftSection={<IconCrown size={16} />}
                      >
                        Upgrade to Pro
                      </Button>
                    )
                  ) : (
                    <Button variant="default" fullWidth disabled>
                      Included in your plan
                    </Button>
                  )}
                </Stack>
              </Card>
            </Grid.Col>
          );
        })}
      </Grid>
        </>
      )}
    </Stack>
  );
}
