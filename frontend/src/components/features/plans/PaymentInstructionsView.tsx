"use client";

import {
  Badge,
  Button,
  Card,
  CopyButton,
  Divider,
  Group,
  List,
  Paper,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconArrowLeft, IconCheck, IconCopy } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MobileBankingLogo } from "@/components/common/MobileBankingLogo";
import { PageHeader } from "@/components/common/PageHeader";
import {
  DEFAULT_PAYMENT_NUMBERS,
  getMobileBankingInfo,
  isMobileBankingPlatform,
} from "@/config/payments";
import { formatBdt } from "@/lib/format";
import { getPlan } from "@/mock/accounts";
import {
  fetchPaymentMethodsApi,
  fetchPublicPlansApi,
  submitManualPaymentApi,
} from "@/services/plans.service";
import type { PaymentNumbers } from "@/types";

export function PaymentInstructionsView({ gateway }: { gateway: string }) {
  const router = useRouter();
  const [paymentNumbers, setPaymentNumbers] = useState<PaymentNumbers>(DEFAULT_PAYMENT_NUMBERS);
  const [proPriceBdt, setProPriceBdt] = useState<number>(getPlan("pro").priceBdt);

  const validGateway = isMobileBankingPlatform(gateway) ? gateway : "bkash";
  const info = getMobileBankingInfo(validGateway);
  const receiverNumber = paymentNumbers[validGateway] ?? DEFAULT_PAYMENT_NUMBERS[validGateway];

  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [methodsRes, plansRes] = await Promise.all([
        fetchPaymentMethodsApi(),
        fetchPublicPlansApi(),
      ]);
      if (cancelled) return;
      if (methodsRes.ok) setPaymentNumbers(methodsRes.data);
      if (plansRes.ok) {
        const pro = plansRes.data.find((p) => p.id === "pro");
        if (pro) setProPriceBdt(pro.priceBdt);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSender = senderNumber.trim();
    const cleanedTrx = trxId.trim();
    if (cleanedSender.length < 7) {
      setError(`Please enter the ${info.name} number you sent money from.`);
      return;
    }
    if (cleanedTrx.length < 5) {
      setError("Please paste a valid Transaction ID (at least 5 characters).");
      return;
    }
    setError(null);
    setSubmitting(true);
    const res = await submitManualPaymentApi({
      gateway: validGateway,
      senderNumber: cleanedSender,
      transactionRef: cleanedTrx,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    notifications.show({
      title: "Payment submitted for verification",
      message: `${info.name} TrxID ${res.data.transactionId} received. Your Pro plan will be activated once verified by admin.`,
      color: "yellow",
    });
    router.push("/plans");
  };

  return (
    <Stack gap="lg" maw={580} mx="auto">
      <div>
        <Button
          component={Link}
          href="/plans/upgrade/payment"
          variant="subtle"
          color="gray"
          size="xs"
          px={6}
          mb="xs"
          leftSection={<IconArrowLeft size={14} />}
        >
          Change payment method
        </Button>
        <PageHeader
          title={`Pay with ${info.name}`}
          actions={
            <Group gap="xs">
              <MobileBankingLogo platform={validGateway} size={26} />
              <Badge variant="light" color="gray">
                {info.accountType}
              </Badge>
            </Group>
          }
        />
      </div>

      {/* Send money number + amount */}
      <Card>
        <Stack gap="md">
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
            <div>
              <Text fz={11} fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                Send Money
              </Text>
              <Text fz={24} fw={800} ff="monospace" mt={4}>
                {receiverNumber}
              </Text>
            </div>
            <CopyButton value={receiverNumber} timeout={1800}>
              {({ copied, copy }) => (
                <Button
                  variant="default"
                  size="xs"
                  onClick={copy}
                  leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                >
                  {copied ? "Copied" : "Copy number"}
                </Button>
              )}
            </CopyButton>
          </Group>

          <Paper
            withBorder
            p="sm"
            radius="md"
            style={{ background: "var(--app-surface-subtle)" }}
          >
            <Group justify="space-between">
              <Text fz="xs" c="dimmed" fw={500}>
                Exact amount to send
              </Text>
              <Text fz="md" fw={800} ff="monospace">
                {formatBdt(proPriceBdt)}
              </Text>
            </Group>
          </Paper>

          <Divider />

          <div>
            <Text fz="xs" fw={600} tt="uppercase" lts="0.06em" c="dimmed" mb="xs">
              How to
            </Text>
            <List type="ordered" spacing={6} fz="sm">
              <List.Item>
                Open your {info.name} app or dial{" "}
                <Text component="span" ff="monospace">
                  {info.dialCode}
                </Text>
                .
              </List.Item>
              <List.Item>
                Select Send Money and enter{" "}
                <Text component="span" ff="monospace">
                  {receiverNumber}
                </Text>
                .
              </List.Item>
              <List.Item>
                Enter the exact amount{" "}
                <Text component="span" ff="monospace">
                  {formatBdt(proPriceBdt)}
                </Text>{" "}
                and confirm your PIN.
              </List.Item>
              <List.Item>
                Copy the Transaction ID from the confirmation SMS and paste it below.
              </List.Item>
            </List>
          </div>

          <Divider />

          <form onSubmit={handleSubmit}>
            <Stack gap="sm">
              <TextInput
                label={`Your ${info.name} number`}
                placeholder="e.g. 01711-000000"
                value={senderNumber}
                onChange={(e) => {
                  setSenderNumber(e.currentTarget.value);
                  if (error) setError(null);
                }}
                required
                styles={{ input: { fontFamily: "monospace" } }}
              />
              <TextInput
                label="Transaction ID (TrxID)"
                placeholder="e.g. 8N7A6K9M2P"
                value={trxId}
                onChange={(e) => {
                  setTrxId(e.currentTarget.value);
                  if (error) setError(null);
                }}
                error={error}
                required
                styles={{ input: { fontFamily: "monospace" } }}
              />
              <Button type="submit" size="md" fullWidth loading={submitting}>
                Submit for verification
              </Button>
            </Stack>
          </form>
        </Stack>
      </Card>
    </Stack>
  );
}
