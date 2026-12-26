"use client";

import { BarChart } from "@mantine/charts";
import {
  Box,
  Card,
  Grid,
  Group,
  Progress,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { percent } from "@/lib/format";
import { progressByRange, studyCalendarByRange, type ProgressRange } from "@/mock/workspace";
import { fetchProgressApi, type BackendProgressResponse } from "@/services/workspace.service";
import { useSession } from "@/stores/session";

const levelBg: Record<number, string> = {
  0: "var(--app-surface-2)",
  1: "var(--mantine-color-brand-1)",
  2: "var(--mantine-color-brand-3)",
  3: "var(--mantine-color-brand-6)",
};

// Module-level cache so revisiting Dashboard or switching ranges is instant with zero mock flash
const progressCache: Partial<Record<ProgressRange, BackendProgressResponse>> = {};

export function ProgressView({ title = "Progress" }: { title?: string }) {
  const [range, setRange] = useState<ProgressRange>("week");
  const [live, setLive] = useState<Partial<Record<ProgressRange, BackendProgressResponse>>>(() => ({
    ...progressCache,
  }));
  const [offlineFallback, setOfflineFallback] = useState(false);
  const sessionWeeklyGoal = useSession((s) => s.weeklyGoal);

  useEffect(() => {
    if (!hasAuthToken()) return;
    let cancelled = false;
    void fetchProgressApi(range).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        progressCache[range] = res.data;
        setLive((prev) => ({ ...prev, [range]: res.data }));
        setOfflineFallback(false);
      } else if (res.error.status === 0) {
        setOfflineFallback(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const liveData = live[range];
  const isWaitingForBackend = hasAuthToken() && !liveData && !offlineFallback;
  const fallbackData = progressByRange[range];
  const fallbackCalendar = studyCalendarByRange[range];

  const data = liveData
    ? {
        rangeLabel: liveData.range_label,
        activities: liveData.total,
        activitiesDelta: liveData.activities_delta,
        streak: liveData.streak_days,
        bestStreak: liveData.best_streak_days,
        avgQuizScore: liveData.avg_quiz_score,
        quizScoreDelta: liveData.quiz_score_delta,
        weeklyDone: liveData.weekly_done,
        perDay: liveData.per_day,
        byType: liveData.by_type,
      }
    : fallbackData;

  const weeklyGoal = liveData?.weekly_goal || sessionWeeklyGoal;
  const calendar = liveData ? liveData.calendar : fallbackCalendar;
  const maxByType = Math.max(...data.byType.map((t) => t.count), 1);

  const rangeControl = (
    <SegmentedControl
      size="sm"
      value={range}
      onChange={(v) => setRange(v as ProgressRange)}
      data={[
        { label: "This week", value: "week" },
        { label: "Last week", value: "last-week" },
        { label: "This month", value: "month" },
        { label: "Last month", value: "last-month" },
      ]}
    />
  );

  return (
    <Stack gap="md">
      {title ? (
        <PageHeader title={title} actions={rangeControl} />
      ) : (
        <Group justify="flex-end">{rangeControl}</Group>
      )}

      {isWaitingForBackend ? (
        <>
          <Grid gap={{ base: "xs", sm: "md" }} align="stretch">
            {[0, 1, 2, 3].map((idx) => (
              <Grid.Col key={idx} span={{ base: idx === 3 ? 12 : 4, lg: 3 }}>
                <Card h="100%" py={{ base: 12, sm: 16 }} px={{ base: 10, sm: 18 }}>
                  <Skeleton height={11} width="45%" radius="sm" />
                  <Skeleton height={26} width="55%" radius="sm" mt={10} />
                  <Skeleton height={12} width="35%" radius="sm" mt={10} />
                </Card>
              </Grid.Col>
            ))}
          </Grid>
          <Grid gap="md">
            <Grid.Col span={{ base: 12, lg: 8 }}>
              <Card p="lg">
                <Skeleton height={16} width={140} radius="sm" mb="md" />
                <Skeleton height={205} radius="md" />
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 4 }}>
              <Card p="lg">
                <Skeleton height={16} width={130} radius="sm" mb="md" />
                <Stack gap="md">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} height={28} radius="sm" />
                  ))}
                </Stack>
              </Card>
            </Grid.Col>
          </Grid>
          <Card p="lg">
            <Skeleton height={16} width={160} radius="sm" mb="md" />
            <Skeleton height={64} radius="md" />
          </Card>
        </>
      ) : (
        <>
          {/* 4 KPI cards: 3-in-a-row + full-width Weekly goal on mobile, 4-in-a-row on desktop */}
      <Grid gap={{ base: "xs", sm: "md" }} align="stretch">
        <Grid.Col span={{ base: 4, lg: 3 }}>
          <Card h="100%" py={{ base: 12, sm: 16 }} px={{ base: 10, sm: 18 }}>
            <Text fz={{ base: 10, sm: 11 }} fw={700} c="dimmed" tt="uppercase" lts={0.5} lh={1.25}>
              Activities
            </Text>
            <Text fw={800} fz={{ base: 20, sm: 26 }} lh={1.2} mt={4}>
              {data.activities}
            </Text>
            <Text
              fz={{ base: 11, sm: "xs" }}
              c={data.activitiesDelta < 0 ? "red" : "teal"}
              fw={600}
              mt={6}
            >
              {data.activitiesDelta < 0
                ? `▼ ${data.activitiesDelta}`
                : `▲ +${data.activitiesDelta}`}
            </Text>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 4, lg: 3 }}>
          <Card h="100%" py={{ base: 12, sm: 16 }} px={{ base: 10, sm: 18 }}>
            <Text fz={{ base: 10, sm: 11 }} fw={700} c="dimmed" tt="uppercase" lts={0.5} lh={1.25}>
              Streak
            </Text>
            <Group align="baseline" gap={4} wrap="nowrap" mt={4}>
              <Text fw={800} fz={{ base: 20, sm: 26 }} lh={1.2}>
                {data.streak}
              </Text>
              <Text fw={700} fz={{ base: "xs", sm: "md" }}>
                days
              </Text>
            </Group>
            <Text fz={{ base: 11, sm: "xs" }} c="dimmed" mt={6}>
              Best: {data.bestStreak} days
            </Text>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 4, lg: 3 }}>
          <Card h="100%" py={{ base: 12, sm: 16 }} px={{ base: 10, sm: 18 }}>
            <Text fz={{ base: 10, sm: 11 }} fw={700} c="dimmed" tt="uppercase" lts={0.5} lh={1.25}>
              Avg.
            </Text>
            <Text fw={800} fz={{ base: 20, sm: 26 }} lh={1.2} mt={4}>
              {data.avgQuizScore}%
            </Text>
            <Text
              fz={{ base: 11, sm: "xs" }}
              c={data.quizScoreDelta < 0 ? "red" : "teal"}
              fw={600}
              mt={6}
            >
              {data.quizScoreDelta < 0
                ? `▼ ${Math.abs(data.quizScoreDelta)}%`
                : `▲ ${data.quizScoreDelta}%`}
            </Text>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3 }}>
          <Card h="100%" py={16} px={18}>
            <Text fz={11} fw={700} c="dimmed" tt="uppercase" lts={0.6}>
              Weekly goal
            </Text>
            <Text fw={800} fz={26} lh={1.2} mt={4}>
              {data.weeklyDone} / {weeklyGoal}
            </Text>
            <Progress
              value={percent(data.weeklyDone, weeklyGoal)}
              size="sm"
              radius="xl"
              mt={12}
            />
          </Card>
        </Grid.Col>
      </Grid>

      {/* BarChart + By activity type */}
      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card h="100%" p="lg">
            <Group justify="space-between" mb="sm">
              <Text fw={700} fz="md">
                Activities per day
              </Text>
              <Text fz="xs" c="dimmed">
                {data.rangeLabel}
              </Text>
            </Group>

            <BarChart
              h={205}
              data={data.perDay}
              dataKey="day"
              series={[{ name: "count", label: "Activities", color: "brand.6" }]}
              gridAxis="none"
              withYAxis={false}
              tickLine="none"
              maxBarWidth={38}
              barProps={{
                radius: 8,
                isAnimationActive: true,
                animationDuration: 750,
                animationEasing: "ease-out",
              }}
            />
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card h="100%" p="lg">
            <Text fw={700} fz="md" mb="md">
              By activity type
            </Text>

            <Stack gap="sm">
              {data.byType.map((item) => (
                <div key={item.type}>
                  <Group justify="space-between" mb={5}>
                    <Text fz="sm" fw={500}>
                      {item.type}
                    </Text>
                    <Text fz="sm" fw={700}>
                      {item.count}
                    </Text>
                  </Group>
                  <Progress
                    value={percent(item.count, maxByType)}
                    color="brand"
                    size="sm"
                    radius="xl"
                  />
                </div>
              ))}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>

      {/* Study calendar */}
      <Card p="lg">
        <Group justify="space-between" mb="sm" wrap="wrap">
          <Group gap="xs" align="baseline">
            <Text fw={700} fz="md">
              Study calendar
            </Text>
            <Text fz="xs" c="dimmed" ff="monospace">
              {data.rangeLabel}
            </Text>
          </Group>
          <Group gap={6} align="center">
            <Text fz="xs" c="dimmed">
              Less
            </Text>
            {[0, 1, 2, 3].map((lvl) => (
              <Box
                key={lvl}
                w={12}
                h={12}
                style={{
                  borderRadius: 4,
                  background: levelBg[lvl],
                  border: "1px solid var(--app-border)",
                }}
              />
            ))}
            <Text fz="xs" c="dimmed">
              More
            </Text>
          </Group>
        </Group>

        <Box
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${calendar.columns}, minmax(18px, 1fr))`,
            gap: 8,
          }}
        >
          {calendar.cells.map((cell) => (
            <Stack key={cell.label} gap={4} align="stretch">
              <Tooltip
                label={`${cell.label}: ${cell.count === 0 ? "No" : cell.count} ${cell.count === 1 ? "activity" : "activities"}`}
              >
                <Box
                  h={calendar.columns === 7 ? { base: 38, sm: 52 } : { base: 24, sm: 36 }}
                  style={{
                    borderRadius: 8,
                    background: levelBg[cell.level],
                    border: "1px solid var(--app-border)",
                  }}
                />
              </Tooltip>
              {cell.shortLabel && (
                <Text fz={11} c="dimmed" ta="center" ff="monospace">
                  {cell.shortLabel}
                </Text>
              )}
            </Stack>
          ))}
        </Box>
      </Card>
        </>
      )}
    </Stack>
  );
}
