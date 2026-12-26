import { Center, Loader, Stack, Text } from "@mantine/core";

export function FullPageLoader({ label = "Opening your workspace…" }: { label?: string }) {
  return (
    <Center mih="100dvh" bg="var(--app-bg)">
      <Stack align="center" gap="sm">
        <Loader size="md" />
        <Text fz="sm" c="dimmed">
          {label}
        </Text>
      </Stack>
    </Center>
  );
}
