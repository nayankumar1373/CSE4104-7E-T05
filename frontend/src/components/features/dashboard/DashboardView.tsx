"use client";

import { BarChart, LineChart } from "@mantine/charts";
import {
  Box,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useWorkspace } from "@/stores/workspace";
import classes from "./DashboardView.module.css";
import { StudyHeatmap } from "./StudyHeatmap";

const weeklyActivityData = [
  { day: "Mon", sessions: 4 },
  { day: "Tue", sessions: 6 },
  { day: "Wed", sessions: 3 },
  { day: "Thu", sessions: 5 },
  { day: "Fri", sessions: 4 },
  { day: "Sat", sessions: 2 },
  { day: "Sun", sessions: 4 },
];

const improvementData = [
  { week: "W1", score: 62 },
  { week: "W2", score: 68 },
  { week: "W3", score: 71 },
  { week: "W4", score: 76 },
  { week: "W5", score: 80 },
  { week: "W6", score: 86 },
];

export function DashboardView() {
  const documents = useWorkspace((s) => s.documents);
  const readyCount = documents.filter((d) => d.status === "ready").length;
  const [dailyProgress, setDailyProgress] = useState(0);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setDailyProgress(87));
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <Stack gap={36}>
      {/* Row 1: 4-column Bento Metrics */}
      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
        <div className={classes.metricTile}>
          <Text className={classes.metricLabel}>Current streak</Text>
          <Text fz={26} fw={600} lh={1.1} className={classes.tabular}>
            12 days
          </Text>
          <Box className={classes.metricFooter}>
            <Text fz={11.5} c="dimmed" ff="monospace">
              Best 15
            </Text>
          </Box>
        </div>

        <div className={classes.metricTile}>
          <Text className={classes.metricLabel}>Daily spend</Text>
          <Group align="baseline" gap={6} wrap="nowrap">
            <Text fz={26} fw={600} lh={1.1} className={classes.tabular}>
              1h 45m
            </Text>
            <Text fz={11.5} c="dimmed" ff="monospace">
              / 2h
            </Text>
          </Group>
          <Box className={classes.metricFooter}>
            <Progress
              value={dailyProgress}
              transitionDuration={750}
              color="brand"
              size={4}
              radius="xl"
              w="100%"
              aria-label="Daily study time"
            />
          </Box>
        </div>

        <div className={classes.metricTile}>
          <Text className={classes.metricLabel}>Total spend</Text>
          <Text fz={26} fw={600} lh={1.1} className={classes.tabular}>
            48.5 hrs
          </Text>
          <Box className={classes.metricFooter}>
            <Text fz={11.5} c="dimmed" ff="monospace">
              Last 12 months
            </Text>
          </Box>
        </div>

        <UnstyledButton component={Link} href="/documents" className={classes.metricTile}>
          <Text className={classes.metricLabel}>Total documents</Text>
          <Text fz={26} fw={600} lh={1.1} className={classes.tabular}>
            {documents.length}
          </Text>
          <Group gap={6} wrap="nowrap" className={classes.metricFooter}>
            <Box className={classes.dot} bg="#10B981" />
            <Text fz={11.5} c="dimmed" ff="monospace">
              {readyCount} ready
            </Text>
          </Group>
        </UnstyledButton>
      </SimpleGrid>

      {/* Row 2: 52-week Study Activity Heatmap */}
      <StudyHeatmap />

      {/* Row 3: Weekly activity & Improvement charts */}
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <div className={classes.chartTile}>
          <Group justify="space-between" align="baseline" mb="md">
            <Text fw={600} fz={14} lts="-0.02em">
              Weekly activity
            </Text>
            <Text fz={11.5} c="dimmed" ff="monospace">
              28 sessions · This week
            </Text>
          </Group>
          <BarChart
            h={210}
            data={weeklyActivityData}
            dataKey="day"
            series={[{ name: "sessions", label: "Sessions", color: "brand.6" }]}
            tickLine="none"
            gridAxis="y"
            barProps={{
              radius: [4, 4, 0, 0],
              maxBarSize: 28,
              isAnimationActive: true,
              animationDuration: 750,
              animationEasing: "ease-out",
            }}
          />
        </div>

        <div className={classes.chartTile}>
          <Group justify="space-between" align="baseline" mb="md">
            <Text fw={600} fz={14} lts="-0.02em">
              Improvement
            </Text>
            <Group gap={6} wrap="nowrap">
              <Box className={classes.dot} bg="#10B981" />
              <Text fz={11.5} c="dimmed" ff="monospace">
                +24% mastery
              </Text>
            </Group>
          </Group>
          <LineChart
            h={210}
            data={improvementData}
            dataKey="week"
            series={[{ name: "score", label: "Mastery", color: "brand.6" }]}
            curveType="monotone"
            strokeWidth={2.5}
            tickLine="none"
            gridAxis="y"
            unit="%"
            yAxisProps={{ domain: [50, 100] }}
            lineProps={{
              isAnimationActive: true,
              animationDuration: 900,
              animationEasing: "ease-out",
            }}
          />
        </div>
      </SimpleGrid>
    </Stack>
  );
}
