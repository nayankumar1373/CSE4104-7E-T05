"use client";

import {
  Box,
  Button,
  Group,
  ScrollArea,
  Skeleton,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { IconArrowRight, IconReceipt } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { formatGatewayName } from "@/config/payments";
import { hasAuthToken } from "@/lib/api-client";
import { formatBdt } from "@/lib/format";
import { fetchStudentPaymentsApi } from "@/services/plans.service";
import type { Payment, PaymentStatus } from "@/types";

function StatusDot({ status, isActive }: { status: PaymentStatus; isActive: boolean }) {
  const config =
    status === "paid"
      ? isActive
        ? { color: "#10B981", label: "Active", textColor: "#059669" }
        : { color: "#94A3B8", label: "Expired", textColor: "#64748B" }
      : status === "pending"
        ? { color: "#F59E0B", label: "Pending", textColor: "#B45309" }
        : { color: "#EF4444", label: "Failed", textColor: "#DC2626" };

  return (
    <Group gap={6} wrap="nowrap">
      <Box
        w={6}
        h={6}
        style={{
          borderRadius: "50%",
          background: config.color,
          flexShrink: 0,
        }}
      />
      <Text fz={12.5} fw={500} c={config.textColor}>
        {config.label}
      </Text>
    </Group>
  );
}

export function PaymentHistoryView() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!hasAuthToken()) {
        setLoading(false);
        return;
      }
      const res = await fetchStudentPaymentsApi();
      if (cancelled) return;
      setLoading(false);
      if (res.ok) setPayments(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Stack gap="xl">
      <PageHeader
        title="Payment History"
        actions={
          <Button
            component={Link}
            href="/plans"
            variant="default"
            size="xs"
            rightSection={<IconArrowRight size={14} />}
          >
            Plans & Usage
          </Button>
        }
      />

      {loading ? (
        <Stack gap="sm">
          <Skeleton height={44} radius="md" />
          <Skeleton height={44} radius="md" />
          <Skeleton height={44} radius="md" />
        </Stack>
      ) : payments.length === 0 ? (
        <Box
          py={56}
          px="md"
          style={{
            border: "1px dashed var(--app-border)",
            borderRadius: 12,
            textAlign: "center",
          }}
        >
          <Stack align="center" gap="xs">
            <Box
              w={40}
              h={40}
              style={{
                borderRadius: 10,
                border: "1px solid var(--app-border)",
                background: "var(--app-surface)",
                display: "grid",
                placeItems: "center",
                color: "#64748B",
              }}
            >
              <IconReceipt size={18} stroke={1.75} />
            </Box>
            <Text fz="sm" fw={600} mt={4}>
              No payments yet
            </Text>
            <Text fz="xs" c="dimmed" maw={320}>
              Your subscription receipts and sandbox transactions will appear here.
            </Text>
            <Button
              component={Link}
              href="/plans"
              size="xs"
              mt="xs"
              rightSection={<IconArrowRight size={14} />}
            >
              View plans
            </Button>
          </Stack>
        </Box>
      ) : (
        <ScrollArea>
          <Table verticalSpacing="sm" horizontalSpacing="sm">
            <Table.Thead>
              <Table.Tr style={{ borderBottom: "1px solid var(--app-border)" }}>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Date
                </Table.Th>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Transaction ID
                </Table.Th>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Plan
                </Table.Th>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Method
                </Table.Th>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Amount
                </Table.Th>
                <Table.Th fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                  Status
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {payments.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>
                    <Text fz={12.5} ff="monospace" c="dimmed">
                      {p.date}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text fz={12.5} ff="monospace" fw={500}>
                      {p.transactionId}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text fz={13} fw={500}>
                      {p.plan === "pro" ? "Pro plan" : "Free plan"}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text fz={12.5} c="dimmed">
                      {formatGatewayName(p.gateway)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text fz={13} ff="monospace" fw={600}>
                      {formatBdt(p.amountBdt)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <StatusDot
                      status={p.status}
                      isActive={p.status === "paid" && p.subscriptionStatus === "active"}
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      )}
    </Stack>
  );
}
