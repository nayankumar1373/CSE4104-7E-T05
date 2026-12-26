"use client";

import {
  Button,
  Card,
  Code,
  EmptyState,
  Group,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconClock,
  IconCrown,
  IconFileAlert,
  IconFiles,
  IconRefresh,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { PageHeader } from "@/components/common/PageHeader";
import { openLimitModal } from "@/stores/session";

export function StatesView() {
  return (
    <Stack gap="lg">
      <PageHeader title="System states" />

      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        {/* 429 Daily limit reached */}
        <Card>
          <Stack justify="space-between" h="100%" gap="md">
            <Stack gap="sm" align="flex-start">
              <ThemeIcon size={40} radius="md" color="yellow" variant="light">
                <IconClock size={22} />
              </ThemeIcon>
              <div>
                <Text fw={700} fz="md">
                  Daily limit reached
                </Text>
                <Text fz="xs" c="dimmed" mt={4}>
                  20 / 20 requests used today. Resets at midnight.
                </Text>
              </div>
              <Group gap="xs">
                <Button
                  component={Link}
                  href="/plans"
                  size="xs"
                  leftSection={<IconCrown size={14} />}
                >
                  Upgrade
                </Button>
                <Button variant="default" size="xs" onClick={openLimitModal}>
                  OK
                </Button>
              </Group>
            </Stack>
            <Code fz="xs" w="fit-content">
              429 DAILY_LIMIT_REACHED
            </Code>
          </Stack>
        </Card>

        {/* 503 AI service unavailable */}
        <Card>
          <Stack justify="space-between" h="100%" gap="md">
            <Stack gap="sm" align="flex-start">
              <ThemeIcon size={40} radius="md" color="red" variant="light">
                <IconAlertTriangle size={22} />
              </ThemeIcon>
              <div>
                <Text fw={700} fz="md">
                  AI service unavailable
                </Text>
                <Text fz="xs" c="dimmed" mt={4}>
                  Request not counted. Try again shortly.
                </Text>
              </div>
              <Button
                size="xs"
                leftSection={<IconRefresh size={14} />}
                onClick={() =>
                  notifications.show({
                    title: "Retrying…",
                    message: "Backup AI gateway responded normally.",
                    color: "teal",
                  })
                }
              >
                Try again
              </Button>
            </Stack>
            <Code fz="xs" w="fit-content">
              503 AI_UNAVAILABLE
            </Code>
          </Stack>
        </Card>

        {/* 400 / 413 File not accepted */}
        <Card>
          <Stack justify="space-between" h="100%" gap="md">
            <Stack gap="sm" align="flex-start">
              <ThemeIcon size={40} radius="md" color="red" variant="light">
                <IconFileAlert size={22} />
              </ThemeIcon>
              <div>
                <Text fw={700} fz="md">
                  File not accepted
                </Text>
                <Text fz="xs" c="dimmed" mt={4}>
                  report.docx unsupported. Use PDF, PNG, or JPG (max 10 MB).
                </Text>
              </div>
              <Button
                component={Link}
                href="/documents"
                size="xs"
                leftSection={<IconUpload size={14} />}
              >
                Choose file
              </Button>
            </Stack>
            <Code fz="xs" w="fit-content">
              400 / 413
            </Code>
          </Stack>
        </Card>

        {/* Empty state */}
        <Card>
          <EmptyState
            py="md"
            icon={<IconFiles size={26} />}
            variant="light"
            title="No documents yet"
            description="Upload a PDF or YouTube link."
          >
            <EmptyState.Actions>
              <Button
                component={Link}
                href="/documents"
                size="xs"
                leftSection={<IconUpload size={14} />}
              >
                Upload file
              </Button>
            </EmptyState.Actions>
          </EmptyState>
        </Card>

        {/* Loading skeleton + progress */}
        <Card>
          <Stack gap="sm">
            <Text fw={700} fz="md">
              Generating flashcards…
            </Text>
            <Skeleton height={12} radius="xl" />
            <Skeleton height={12} width="84%" radius="xl" />
            <Skeleton height={12} width="92%" radius="xl" />
            <Progress value={62} size="sm" radius="xl" animated mt={4} />
          </Stack>
        </Card>

        {/* 401 Unauthorized */}
        <Card>
          <Stack justify="space-between" h="100%" gap="md">
            <Stack gap="sm" align="flex-start">
              <ThemeIcon size={40} radius="md" color="red" variant="light">
                <IconX size={22} />
              </ThemeIcon>
              <div>
                <Text fw={700} fz="md">
                  Incorrect email or password
                </Text>
                <Text fz="xs" c="dimmed" mt={4}>
                  Check your details or reset your password.
                </Text>
              </div>
              <Button component={Link} href="/forgot-password" variant="default" size="xs">
                Reset password
              </Button>
            </Stack>
            <Code fz="xs" w="fit-content">
              401 UNAUTHORIZED
            </Code>
          </Stack>
        </Card>
      </SimpleGrid>
    </Stack>
  );
}
