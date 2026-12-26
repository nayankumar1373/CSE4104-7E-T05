"use client";

import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  NumberInput,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconCheck, IconDownload, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { MobileBankingLogo } from "@/components/common/MobileBankingLogo";
import { PageHeader } from "@/components/common/PageHeader";
import {
  DEFAULT_PAYMENT_NUMBERS,
  formatGatewayName,
  MOBILE_BANKING_PLATFORMS,
} from "@/config/payments";
import { hasAuthToken } from "@/lib/api-client";
import { formatBdt } from "@/lib/format";
import { plans as initialPlans } from "@/mock/accounts";
import {
  fetchAdminOverviewApi,
  fetchAdminPaymentMethodsApi,
  fetchAdminPaymentsApi,
  fetchAdminPlansApi,
  fetchAdminReportCsvApi,
  reviewAdminPaymentApi,
  updateAdminPaymentMethodApi,
  updateAdminPlanApi,
} from "@/services/admin.service";
import type { MobileBankingPlatform, Payment, PaymentNumbers } from "@/types";

export function AdminPlansView() {
  const [freePlanId, setFreePlanId] = useState<number>(1);
  const [proPlanId, setProPlanId] = useState<number>(2);
  const [freeLimit, setFreeLimit] = useState<number | string>(initialPlans[0].dailyLimit);
  const [freeMaxMb, setFreeMaxMb] = useState<number | string>(initialPlans[0].maxFileMb);
  const [freeUsersCount, setFreeUsersCount] = useState<number>(0);

  const [proLimit, setProLimit] = useState<number | string>(initialPlans[1].dailyLimit);
  const [proMaxMb, setProMaxMb] = useState<number | string>(initialPlans[1].maxFileMb);
  const [proPrice, setProPrice] = useState<number | string>(initialPlans[1].priceBdt);
  const [proUsersCount, setProUsersCount] = useState<number>(0);

  const [savedNumbers, setSavedNumbers] = useState<PaymentNumbers>(DEFAULT_PAYMENT_NUMBERS);
  const [savingMethod, setSavingMethod] = useState<MobileBankingPlatform | null>(null);
  const [livePayments, setLivePayments] = useState<Payment[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingPlan, setSavingPlan] = useState<"Free" | "Pro" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draftNumbers, setDraftNumbers] = useState<Partial<PaymentNumbers>>({});

  useEffect(() => {
    if (!hasAuthToken()) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setErrorMsg(null);
      const [plansRes, payRes, methodsRes, overviewRes] = await Promise.all([
        fetchAdminPlansApi(),
        fetchAdminPaymentsApi({ limit: 100 }),
        fetchAdminPaymentMethodsApi(),
        fetchAdminOverviewApi(),
      ]);
      if (cancelled) return;
      setLoading(false);
      if (plansRes.ok) {
        const free = plansRes.data.find((p) => p.name.toLowerCase() === "free");
        const pro = plansRes.data.find((p) => p.name.toLowerCase() === "pro");
        if (free) {
          setFreePlanId(free.plan_id);
          setFreeLimit(free.daily_ai_limit);
          setFreeMaxMb(free.max_file_mb);
        }
        if (pro) {
          setProPlanId(pro.plan_id);
          setProLimit(pro.daily_ai_limit);
          setProMaxMb(pro.max_file_mb);
          setProPrice(pro.price_bdt);
        }
      } else if (plansRes.error.status !== 0) {
        setErrorMsg(plansRes.error.message);
      }
      if (payRes.ok) {
        setLivePayments(payRes.data);
      }
      if (methodsRes.ok) {
        setSavedNumbers(methodsRes.data);
      }
      if (overviewRes.ok) {
        setFreeUsersCount(overviewRes.data.kpis.freeUsers);
        setProUsersCount(overviewRes.data.kpis.proUsers);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const getNumberValue = (id: MobileBankingPlatform) =>
    draftNumbers[id] ?? savedNumbers[id] ?? DEFAULT_PAYMENT_NUMBERS[id];

  const handleSaveNumber = async (id: MobileBankingPlatform, label: string) => {
    const next = getNumberValue(id).trim();
    if (next.length < 5) {
      notifications.show({
        title: "Number required",
        message: `Enter a valid ${label} phone number before saving.`,
        color: "red",
      });
      return;
    }
    setSavingMethod(id);
    const res = await updateAdminPaymentMethodApi(id, next);
    setSavingMethod(null);
    if (!res.ok) {
      notifications.show({
        title: `Could not update ${label} number`,
        message: res.error.message,
        color: "red",
      });
      return;
    }
    setSavedNumbers((prev) => ({ ...prev, [id]: res.data.account_number }));
    setDraftNumbers((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    notifications.show({
      title: `${label} number updated`,
      message: `Students will now see ${res.data.account_number} on the ${label} payment page.`,
      color: "teal",
    });
  };

  const handleApprove = async (payment: Payment) => {
    setReviewingId(payment.id);
    const res = await reviewAdminPaymentApi(payment.id, "approve");
    setReviewingId(null);
    if (!res.ok) {
      notifications.show({
        title: "Could not approve payment",
        message: res.error.message,
        color: "red",
      });
      return;
    }
    setLivePayments((prev) =>
      prev.map((p) => (p.id === payment.id ? { ...p, status: "paid" } : p)),
    );
    setProUsersCount((c) => c + 1);
    setFreeUsersCount((c) => Math.max(0, c - 1));
    notifications.show({
      title: "Pro plan activated",
      message: `Approved ${payment.userName} (${formatGatewayName(payment.gateway)} · ${payment.transactionId}).`,
      color: "teal",
    });
  };

  const handleReject = async (payment: Payment) => {
    setReviewingId(payment.id);
    const res = await reviewAdminPaymentApi(payment.id, "reject");
    setReviewingId(null);
    if (!res.ok) {
      notifications.show({
        title: "Could not reject payment",
        message: res.error.message,
        color: "red",
      });
      return;
    }
    setLivePayments((prev) =>
      prev.map((p) => (p.id === payment.id ? { ...p, status: "failed" } : p)),
    );
    notifications.show({
      title: "Payment rejected",
      message: `Marked ${payment.transactionId} as failed.`,
      color: "red",
    });
  };

  const handleSavePlan = async (planName: "Free" | "Pro") => {
    const planId = planName === "Free" ? freePlanId : proPlanId;
    const payload =
      planName === "Free"
        ? { daily_ai_limit: Number(freeLimit), max_file_mb: Number(freeMaxMb) }
        : {
            daily_ai_limit: Number(proLimit),
            max_file_mb: Number(proMaxMb),
            price_bdt: Number(proPrice),
          };

    if (hasAuthToken()) {
      setSavingPlan(planName);
      const res = await updateAdminPlanApi(planId, payload);
      setSavingPlan(null);
      if (res.ok) {
        notifications.show({
          title: `${planName} plan saved`,
          message: "Updated daily limits and pricing in database.",
          color: "teal",
        });
        return;
      }
      if (res.error.status !== 0) {
        notifications.show({
          title: "Could not save plan",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    notifications.show({
      title: `${planName} plan saved`,
      message: "Updated locally (backend unreachable).",
      color: "teal",
    });
  };

  const allPayments = livePayments;

  const handleExportCsv = async () => {
    let csvText = "";
    if (hasAuthToken()) {
      const res = await fetchAdminReportCsvApi({ type: "payments" });
      if (res.ok) {
        csvText = res.data;
      } else if (res.error.status !== 0) {
        notifications.show({
          title: "Export failed",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    if (!csvText) {
      const header = "Date,User,Plan,Gateway,Transaction,Amount (BDT),Status\n";
      const rows = allPayments
        .map(
          (p) =>
            `${p.date},"${p.userName}",Pro,${formatGatewayName(p.gateway)},${p.transactionId},${p.amountBdt},${p.status}`,
        )
        .join("\n");
      csvText = header + rows;
    }

    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "edunexa-payments.csv";
    a.click();
    URL.revokeObjectURL(url);
    notifications.show({
      title: "CSV exported",
      message: "Downloaded edunexa-payments.csv.",
      color: "teal",
    });
  };

  return (
    <Stack gap="lg">
      <PageHeader title="Plans & payments" actions={loading ? <Loader size="xs" /> : undefined} />

      {errorMsg && (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Could not load plans">
          {errorMsg}
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Card>
          <Stack gap="md">
            <Group justify="space-between">
              <Text fw={700} fz="md">
                Free plan
              </Text>
              <Badge color="gray" variant="light">
                {freeUsersCount.toLocaleString()} users
              </Badge>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              <NumberInput
                label="Daily AI request limit"
                min={1}
                max={500}
                value={freeLimit}
                onChange={setFreeLimit}
              />
              <NumberInput
                label="Max file size (MB)"
                min={1}
                max={100}
                value={freeMaxMb}
                onChange={setFreeMaxMb}
              />
            </SimpleGrid>

            <NumberInput label="Price (BDT / month)" value={0} disabled w={{ sm: "48%" }} />

            <div>
              <Button loading={savingPlan === "Free"} onClick={() => void handleSavePlan("Free")}>
                Save Free plan
              </Button>
            </div>
          </Stack>
        </Card>

        <Card>
          <Stack gap="md">
            <Group justify="space-between">
              <Text fw={700} fz="md">
                Pro plan
              </Text>
              <Badge color="brand" variant="light">
                {proUsersCount.toLocaleString()} users
              </Badge>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              <NumberInput
                label="Daily AI request limit"
                min={10}
                max={5000}
                value={proLimit}
                onChange={setProLimit}
              />
              <NumberInput
                label="Max file size (MB)"
                min={5}
                max={500}
                value={proMaxMb}
                onChange={setProMaxMb}
              />
            </SimpleGrid>

            <NumberInput
              label="Price (BDT / month)"
              min={0}
              value={proPrice}
              onChange={setProPrice}
              w={{ sm: "48%" }}
            />

            <div>
              <Button loading={savingPlan === "Pro"} onClick={() => void handleSavePlan("Pro")}>
                Save Pro plan
              </Button>
            </div>
          </Stack>
        </Card>
      </SimpleGrid>

      {/* Mobile Banking Payment Numbers */}
      <Card>
        <Stack gap="md">
          <div>
            <Text fw={700} fz="md">
              Mobile banking payment numbers
            </Text>
            <Text fz="xs" c="dimmed">
              Update the Send Money number individually for each platform. Changes apply immediately
              on student checkout pages.
            </Text>
          </div>

          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            {MOBILE_BANKING_PLATFORMS.map((platform) => {
              const currentSaved =
                savedNumbers[platform.id] ?? DEFAULT_PAYMENT_NUMBERS[platform.id];
              const value = getNumberValue(platform.id);
              const isDirty = value.trim() !== currentSaved;

              return (
                <Paper
                  key={platform.id}
                  withBorder
                  p="md"
                  radius="md"
                  style={{ background: "var(--app-surface-subtle)" }}
                >
                  <Stack gap="sm">
                    <Group justify="space-between">
                      <Group gap={10}>
                        <MobileBankingLogo platform={platform.id} size={28} />
                        <Text fw={700} fz="sm">
                          {platform.name}
                        </Text>
                      </Group>
                      <Text fz={11.5} ff="monospace" c="dimmed">
                        {platform.accountType} · {platform.dialCode}
                      </Text>
                    </Group>

                    <Group gap="xs" align="flex-end" wrap="nowrap">
                      <TextInput
                        aria-label={`${platform.name} number`}
                        value={value}
                        onChange={(e) => {
                          const val = e.currentTarget.value;
                          setDraftNumbers((prev) => ({ ...prev, [platform.id]: val }));
                        }}
                        placeholder="01XXX-XXXXXX"
                        style={{ flex: 1 }}
                        styles={{ input: { fontFamily: "monospace" } }}
                      />
                      <Button
                        size="sm"
                        variant={isDirty ? "filled" : "default"}
                        leftSection={<IconCheck size={14} />}
                        loading={savingMethod === platform.id}
                        onClick={() => void handleSaveNumber(platform.id, platform.name)}
                      >
                        Save
                      </Button>
                    </Group>
                  </Stack>
                </Paper>
              );
            })}
          </SimpleGrid>
        </Stack>
      </Card>

      <Card p={0}>
        <Group
          p="md"
          justify="space-between"
          style={{ borderBottom: "1px solid var(--app-border)" }}
        >
          <Text fw={700} fz="md">
            Payment records
          </Text>
          <Button
            variant="default"
            size="xs"
            leftSection={<IconDownload size={14} />}
            onClick={() => void handleExportCsv()}
          >
            Export CSV
          </Button>
        </Group>

        <ScrollArea>
          <Table miw={780}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th pl="lg">Date</Table.Th>
                <Table.Th>User</Table.Th>
                <Table.Th>Plan</Table.Th>
                <Table.Th>Method</Table.Th>
                <Table.Th>Transaction ID</Table.Th>
                <Table.Th>Amount</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th pr="lg" ta="right">
                  Action
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {allPayments.length === 0 ? (
                <Table.Tr>
                  <Table.Td colSpan={8} py="xl">
                    <Text ta="center" fz="sm" c="dimmed">
                      No payment records yet.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                allPayments.map((p) => (
                  <Table.Tr key={p.id}>
                    <Table.Td pl="lg">
                      <Text fz="sm">{p.date}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm" fw={600}>
                        {p.userName}
                      </Text>
                      {p.senderNumber && (
                        <Text fz="xs" ff="monospace" c="dimmed">
                          From: {p.senderNumber}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm">Pro</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm">{formatGatewayName(p.gateway)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="xs" ff="monospace" c="dimmed">
                        {p.transactionId}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm" fw={600}>
                        {formatBdt(p.amountBdt)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge
                        color={
                          p.status === "paid" ? "teal" : p.status === "pending" ? "yellow" : "red"
                        }
                        variant="light"
                      >
                        {p.status === "paid"
                          ? "Paid"
                          : p.status === "pending"
                            ? "Pending"
                            : "Failed"}
                      </Badge>
                    </Table.Td>
                    <Table.Td pr="lg" ta="right">
                      {p.status === "pending" ? (
                        <Group gap={6} justify="flex-end" wrap="nowrap">
                          <Button
                            size="xs"
                            color="teal"
                            leftSection={<IconCheck size={13} />}
                            loading={reviewingId === p.id}
                            onClick={() => void handleApprove(p)}
                          >
                            Activate Pro
                          </Button>
                          <Button
                            size="xs"
                            variant="subtle"
                            color="red"
                            px={8}
                            disabled={reviewingId === p.id}
                            onClick={() => void handleReject(p)}
                            aria-label="Reject payment"
                          >
                            <IconX size={14} />
                          </Button>
                        </Group>
                      ) : (
                        <Text fz="xs" c="dimmed">
                          —
                        </Text>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))
              )}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      </Card>
    </Stack>
  );
}
