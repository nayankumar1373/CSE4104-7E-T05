"use client";

import { Button, Code, Group, Modal, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconBolt } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { closeLimitModal, useSession } from "@/stores/session";

/** Global "Daily limit reached" dialog (API 429 DAILY_LIMIT_REACHED). */
export function LimitModal() {
  const opened = useSession((s) => s.limitModalOpen);
  const limit = useSession((s) => s.usage.limit);
  const router = useRouter();

  return (
    <Modal opened={opened} onClose={closeLimitModal} withCloseButton={false} size="sm">
      <Stack gap="md" align="flex-start">
        <ThemeIcon size={48} radius="md" color="yellow" variant="light">
          <IconBolt size={26} />
        </ThemeIcon>
        <div>
          <Text fw={700} fz="lg">
            Daily limit reached
          </Text>
          <Text c="dimmed" fz="sm" mt={4}>
            You have used all {limit} AI requests for today. Your limit resets at midnight, or you
            can upgrade to Pro for 200 requests a day.
          </Text>
        </div>
        <Code fz="xs">API: 429 DAILY_LIMIT_REACHED</Code>
        <Group w="100%" justify="flex-end" gap="sm">
          <Button variant="default" onClick={closeLimitModal}>
            OK
          </Button>
          <Button
            onClick={() => {
              closeLimitModal();
              router.push("/plans");
            }}
          >
            Upgrade to Pro
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
