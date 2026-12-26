"use client";

import { AreaChart } from "@mantine/charts";
import {
  Alert,
  Badge,
  Card,
  Grid,
  Group,
  Loader,
  Progress,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { percent } from "@/lib/format";
import { fetchAdminOverviewApi, type AdminOverviewData } from "@/services/admin.service";

type OverviewRange = "7d" | "30d" | "90d";

function rangeToDates(range: OverviewRange): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const days = range === "7d" ? 6 : range === "30d" ? 29 : 89;
  const start = new Date(now.getTime() - days * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to };
}

const emptyOverview: AdminOverviewData = {
  kpis: {
    totalUsers: 0,
    proUsers: 0,
    freeUsers: 0,
    testerUsers: 0,
    newSignups: 0,
    signupsDelta: 0,
    aiRequestsToday: 0,
    avgPerActiveUser: 0,
    errors24h: 0,
    errorRate: 0,
  },
  activeUsers: 0,
  suspendedUsers: 0,
  signupsPerDay: [],
  usageByFeature: [],
  events: [],
};

const eventBadge = {
  recovered: { label: "Recovered", color: "yellow" },
  error: { label: "Error", color: "red" },
  ok: { label: "OK", color: "teal" },
} as const;

export function AdminOverviewView() {
  const [range, setRange] = useState<OverviewRange>("7d");
  const [liveData, setLiveData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(() => hasAuthToken());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!hasAuthToken()) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetchAdminOverviewApi(rangeToDates(range));
      if (cancelled) return;
      setLoading(false);
      if (res.ok) {
        setLiveData(res.data);
      } else if (res.error.status !== 0) {
        setErrorMsg(res.error.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range]);

  const data = liveData ?? emptyOverview;
  const { kpis } = data;
  const maxFeature = Math.max(...data.usageByFeature.map((f) => f.count), 1);

  return (
    <Stack gap="lg">
      <PageHeader
        title="Admin overview"
        actions={
          <Group gap="sm">
            {loading && <Loader size="xs" />}
            <SegmentedControl
              value={range}
              onChange={(v) => setRange(v as OverviewRange)}
              data={[
                { label: "7 days", value: "7d" },
                { label: "30 days", value: "30d" },
                { label: "90 days", value: "90d" },
              ]}
            />
          </Group>
        }
      />

      {errorMsg && (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Could not load admin overview">
          {errorMsg}
        </Alert>
      )}

      {/* 4 KPI cards */}
      {loading && !liveData ? (
        <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing="md">
          <Skeleton height={106} radius="md" />
          <Skeleton height={106} radius="md" />
          <Skeleton height={106} radius="md" />
          <Skeleton height={106} radius="md" />
        </SimpleGrid>
      ) : (
        <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing="md">
          <Card>
            <Text fz={11} fw={700} c="dimmed" tt="uppercase" lts={0.6}>
              Total students
            </Text>
            <Text fw={800} fz={28} lh={1.2} mt={4}>
              {kpis.totalUsers.toLocaleString()}
            </Text>
            <Text fz="xs" c="dimmed" mt={6}>
              Pro: {kpis.proUsers} · Tester: {kpis.testerUsers ?? 0} · Free:{" "}
              {kpis.freeUsers.toLocaleString()}
            </Text>
          </Card>

          <Card>
            <Text fz={11} fw={700} c="dimmed" tt="uppercase" lts={0.6}>
              New sign-ups ({range})
            </Text>
            <Text fw={800} fz={28} lh={1.2} mt={4}>
              {kpis.newSignups.toLocaleString()}
            </Text>
            <Text fz="xs" c="dimmed" mt={6}>
              Active: {data.activeUsers} · Suspended: {data.suspendedUsers}
            </Text>
          </Card>

          <Card>
            <Text fz={11} fw={700} c="dimmed" tt="uppercase" lts={0.6}>
              AI requests today
            </Text>
            <Text fw={800} fz={28} lh={1.2} mt={4}>
              {kpis.aiRequestsToday.toLocaleString()}
            </Text>
            <Text fz="xs" c="dimmed" mt={6}>
              Avg {kpis.avgPerActiveUser.toFixed(1)} per active student
            </Text>
          </Card>

          <Card>
            <Text fz={11} fw={700} c="dimmed" tt="uppercase" lts={0.6}>
              Errors (24h)
            </Text>
            <Text fw={800} fz={28} lh={1.2} mt={4} c={kpis.errors24h > 0 ? "red" : undefined}>
              {kpis.errors24h}
            </Text>
            <Text fz="xs" c="dimmed" mt={6}>
              {kpis.errorRate}% error rate ({range})
            </Text>
          </Card>
        </SimpleGrid>
      )}

      {/* Sign-ups chart + Usage by feature */}
      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Card h="100%">
            <Text fw={700} fz="md" mb="md">
              New sign-ups per day
            </Text>

            <AreaChart
              h={220}
              data={data.signupsPerDay}
              dataKey="day"
              series={[{ name: "signups", label: "Sign-ups", color: "brand.6" }]}
              curveType="linear"
              withGradient={false}
              fillOpacity={0.14}
              gridAxis="none"
              withYAxis={false}
              tickLine="none"
              withDots={false}
            />
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Card h="100%">
            <Text fw={700} fz="md" mb="md">
              AI usage by feature
            </Text>

            <Stack gap="md">
              {data.usageByFeature.length === 0 ? (
                <Text fz="sm" c="dimmed">
                  No AI usage recorded in this period.
                </Text>
              ) : (
                data.usageByFeature.map((row) => (
                  <Group key={row.feature} gap="md" wrap="nowrap">
                    <Text fz="sm" fw={500} w={116} style={{ flexShrink: 0 }}>
                      {row.feature}
                    </Text>
                    <Progress
                      value={percent(row.count, maxFeature)}
                      color="brand"
                      size="md"
                      radius="xl"
                      style={{ flex: 1 }}
                    />
                    <Text fz="sm" fw={700} w={48} ta="right" style={{ flexShrink: 0 }}>
                      {row.count.toLocaleString()}
                    </Text>
                  </Group>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>

      {/* Recent system events */}
      <Card p={0}>
        <ScrollArea>
          <Table miw={600}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th pl="lg">Time</Table.Th>
                <Table.Th>Event</Table.Th>
                <Table.Th>Module</Table.Th>
                <Table.Th pr="lg" ta="right">
                  Status
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.events.length === 0 ? (
                <Table.Tr>
                  <Table.Td colSpan={4} py="lg">
                    <Text ta="center" fz="sm" c="dimmed">
                      No recent system events.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                data.events.map((ev) => {
                  const cfg = eventBadge[ev.status];
                  return (
                    <Table.Tr key={ev.id}>
                      <Table.Td pl="lg">
                        <Text fz="sm" c="dimmed">
                          {ev.time}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="sm" fw={500}>
                          {ev.event}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="sm" c="dimmed">
                          {ev.module}
                        </Text>
                      </Table.Td>
                      <Table.Td pr="lg" ta="right">
                        <Badge color={cfg.color} variant="light">
                          {cfg.label}
                        </Badge>
                      </Table.Td>
                    </Table.Tr>
                  );
                })
              )}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
    </Stack>
  );
}
