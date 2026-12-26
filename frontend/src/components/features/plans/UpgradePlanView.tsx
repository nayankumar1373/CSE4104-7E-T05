"use client";

import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  List,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
} from "@mantine/core";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconCrown,
  IconFileDescription,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { formatBdt } from "@/lib/format";
import { getPlan } from "@/mock/accounts";

const planSpecs = [
  { label: "Daily AI allowance", value: "200 requests / day" },
  { label: "Billing cycle", value: "30 days (Monthly)" },
  { label: "Renewal", value: "Manual · No auto-charge" },
  { label: "Activation", value: "Within 12 hours" },
];

const termsItems = [
  {
    title: "1. Subscription & Billing",
    body: "The EduNexa Pro plan grants 30 days of expanded access (200 daily AI requests across PDF Chat, YouTube Chat, Flashcards, Magic Notes, and Quizzes) for ৳199 BDT. Plans do not auto-renew without your confirmation.",
  },
  {
    title: "2. Usage & Fair Use Policy",
    body: "Daily AI request quotas reset at 00:00 (BDT). Automated scraping, credential sharing, or abusive high-frequency requests may result in temporary throttling or account suspension.",
  },
  {
    title: "3. Cancellation & Refunds",
    body: "You may switch back to the Free plan at any time. Refund requests for duplicate or erroneous charges are reviewed within 7 business days when submitted with your transaction ID.",
  },
  {
    title: "4. Uploaded Content & Privacy",
    body: "You retain full ownership of all PDFs, lecture slides, notes, and study materials you upload. Files are processed strictly to generate your requested study aids and are not shared with other users.",
  },
  {
    title: "5. Sandbox Mode Notice",
    body: "Payments in this demo environment run through bKash / SSLCommerz sandbox simulation. No real money is deducted and receipts are recorded locally in your Payment History.",
  },
];

export function UpgradePlanView() {
  const router = useRouter();
  const proPlan = getPlan("pro");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  return (
    <Stack gap="lg" maw={680} mx="auto">
      <div>
        <Button
          component={Link}
          href="/plans"
          variant="subtle"
          color="gray"
          size="xs"
          px={6}
          mb="xs"
          leftSection={<IconArrowLeft size={14} />}
        >
          Back to Plans
        </Button>
        <PageHeader
          title="Upgrade to Pro"
          actions={
            <Badge color="brand" variant="light" leftSection={<IconCrown size={12} />}>
              Recommended
            </Badge>
          }
        />
      </div>

      <Card>
        <Stack gap="lg">
          <Group justify="space-between" align="flex-start">
            <div>
              <Text fw={700} fz="lg">
                EduNexa {proPlan.name}
              </Text>
              <Text fz="xs" c="dimmed">
                Full study workspace upgrade · 1 month access
              </Text>
            </div>
            <Group align="baseline" gap={4}>
              <Text fw={800} fz={32} lh={1}>
                {formatBdt(proPlan.priceBdt)}
              </Text>
              <Text fz="xs" c="dimmed">
                / month
              </Text>
            </Group>
          </Group>

          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            {planSpecs.map((spec) => (
              <Paper
                key={spec.label}
                withBorder
                p="sm"
                radius="md"
                style={{ background: "var(--app-surface-subtle)" }}
              >
                <Text fz={11} fw={600} tt="uppercase" lts="0.05em" c="dimmed">
                  {spec.label}
                </Text>
                <Text fz="sm" fw={600} mt={2}>
                  {spec.value}
                </Text>
              </Paper>
            ))}
          </SimpleGrid>

          <Divider />

          <div>
            <Text fz="xs" fw={600} tt="uppercase" lts="0.06em" c="dimmed" mb="xs">
              What’s included
            </Text>
            <List
              spacing="xs"
              center
              icon={
                <ThemeIcon size={20} radius="xl" color="teal" variant="light">
                  <IconCheck size={12} stroke={2.5} />
                </ThemeIcon>
              }
            >
              {proPlan.features.map((f) => (
                <List.Item key={f}>
                  <Text fz="sm">{f}</Text>
                </List.Item>
              ))}
              <List.Item>
                <Text fz="sm">Higher upload priority and faster AI responses</Text>
              </List.Item>
              <List.Item>
                <Text fz="sm">Full transaction receipts saved in Payment History</Text>
              </List.Item>
            </List>
          </div>

          <Divider />

          {/* Terms & Conditions */}
          <div>
            <Group gap={6} mb="xs">
              <IconFileDescription size={15} color="#64748B" />
              <Text fz="xs" fw={600} tt="uppercase" lts="0.06em" c="dimmed">
                Terms & Conditions
              </Text>
            </Group>
            <Paper
              withBorder
              radius="md"
              p="sm"
              style={{ background: "var(--app-surface-subtle)" }}
            >
              <ScrollArea h={168} offsetScrollbars scrollbarSize={6}>
                <Stack gap="sm" pr="xs">
                  {termsItems.map((item) => (
                    <Box key={item.title}>
                      <Text fz="xs" fw={700} mb={2}>
                        {item.title}
                      </Text>
                      <Text fz="xs" c="dimmed" lh={1.55}>
                        {item.body}
                      </Text>
                    </Box>
                  ))}
                </Stack>
              </ScrollArea>
            </Paper>
          </div>

          <Checkbox
            size="xs"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.currentTarget.checked)}
            styles={{ body: { alignItems: "flex-start" }, input: { marginTop: 2 } }}
            label={
              <Text fz={11.5} fw={500} lh={1.4} c="dimmed">
                I have read and agree to the EduNexa Pro Terms & Conditions, Fair Use Policy, and
                Refund Policy.
              </Text>
            }
          />

          <Divider />

          <Group justify="space-between">
            <div>
              <Text fz="sm" fw={600}>
                Total due today
              </Text>
              <Text fz="xs" c="dimmed">
                Includes all applicable taxes · 30-day access
              </Text>
            </div>
            <Text fz="lg" fw={800}>
              {formatBdt(proPlan.priceBdt)}
            </Text>
          </Group>

          <Button
            size="md"
            fullWidth
            disabled={!acceptedTerms}
            rightSection={<IconArrowRight size={16} />}
            onClick={() => router.push("/plans/upgrade/payment")}
          >
            Show payment
          </Button>
        </Stack>
      </Card>
    </Stack>
  );
}
