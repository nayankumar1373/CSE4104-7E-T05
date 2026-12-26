"use client";

import {
  Button,
  Card,
  Divider,
  Group,
  Paper,
  Radio,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MobileBankingLogo } from "@/components/common/MobileBankingLogo";
import { PageHeader } from "@/components/common/PageHeader";
import { MOBILE_BANKING_PLATFORMS } from "@/config/payments";
import { formatBdt } from "@/lib/format";
import { getPlan } from "@/mock/accounts";
import type { MobileBankingPlatform } from "@/types";

export function CheckoutPlanView() {
  const router = useRouter();
  const proPlan = getPlan("pro");
  const [platform, setPlatform] = useState<MobileBankingPlatform>("bkash");

  return (
    <Stack gap="lg" maw={560} mx="auto">
      <div>
        <Button
          component={Link}
          href="/plans/upgrade"
          variant="subtle"
          color="gray"
          size="xs"
          px={6}
          mb="xs"
          leftSection={<IconArrowLeft size={14} />}
        >
          Back to Plan Details
        </Button>
        <PageHeader title="Select Payment Method" />
      </div>

      <Card>
        <Stack gap="md">
          <Text fw={700} fz="md">
            Choose a mobile banking platform
          </Text>

          <Stack gap="xs">
            {MOBILE_BANKING_PLATFORMS.map((p) => {
              const selected = platform === p.id;
              return (
                <UnstyledButton key={p.id} onClick={() => setPlatform(p.id)} w="100%">
                  <Paper
                    withBorder
                    p="md"
                    radius="md"
                    style={{
                      borderColor: selected
                        ? "var(--mantine-color-brand-6)"
                        : "var(--app-border)",
                      borderWidth: selected ? 2 : 1,
                      background: selected
                        ? "var(--mantine-color-brand-0)"
                        : "var(--app-surface)",
                    }}
                  >
                    <Group gap="md" wrap="nowrap">
                      <Radio
                        checked={selected}
                        onChange={() => setPlatform(p.id)}
                        aria-label={p.name}
                      />
                      <MobileBankingLogo platform={p.id} size={34} />
                      <div>
                        <Text fz="sm" fw={700} c={selected ? "brand.9" : undefined}>
                          {p.name}
                        </Text>
                        <Text fz="xs" c={selected ? "brand.7" : "dimmed"} mt={1}>
                          {p.tagline}
                        </Text>
                      </div>
                    </Group>
                  </Paper>
                </UnstyledButton>
              );
            })}
          </Stack>

          <Divider />

          <Group justify="space-between">
            <div>
              <Text fz="sm" fw={600}>
                EduNexa Pro · 1 month
              </Text>
              <Text fz="xs" c="dimmed">
                200 AI requests / day
              </Text>
            </div>
            <Text fz="lg" fw={800}>
              {formatBdt(proPlan.priceBdt)}
            </Text>
          </Group>

          <Button
            size="md"
            fullWidth
            rightSection={<IconArrowRight size={16} />}
            onClick={() => router.push(`/plans/upgrade/payment/${platform}`)}
          >
            Continue to payment
          </Button>
        </Stack>
      </Card>
    </Stack>
  );
}
