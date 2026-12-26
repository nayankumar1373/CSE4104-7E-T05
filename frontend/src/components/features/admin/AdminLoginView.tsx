"use client";

import {
  Alert,
  Box,
  Button,
  Card,
  Center,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconAlertCircle, IconLock, IconMail, IconShieldLock } from "@tabler/icons-react";
import { useState } from "react";
import { Logo } from "@/components/common/Logo";
import { setAuthToken } from "@/lib/api-client";
import { login, logoutFromBackend } from "@/services/auth.service";
import { signIn } from "@/stores/session";
import type { ApiError } from "@/types";

export function AdminLoginView() {
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<ApiError | null>(null);

  const form = useForm({
    initialValues: {
      email: "",
      password: "",
    },
    validate: {
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : "Enter a valid email address"),
      password: (v) => (v.length >= 1 ? null : "Enter your password"),
    },
  });

  const handleSubmit = form.onSubmit(async (values) => {
    setAuthError(null);
    setSubmitting(true);
    const res = await login({ ...values, remember: true });
    setSubmitting(false);

    if (!res.ok) {
      setAuthError(res.error);
      return;
    }

    if (res.data.role !== "admin") {
      await logoutFromBackend();
      setAuthToken(null);
      setAuthError({
        status: 403,
        code: "FORBIDDEN",
        message: "Administrator credentials are required to access this portal.",
      });
      return;
    }

    signIn(res.data);
  });

  return (
    <Center mih="100dvh" p="md" bg="var(--app-bg)">
      <Box w="100%" maw={400}>
        <Stack gap="lg">
          <Center>
            <Logo href={null} size="md" />
          </Center>

          <Card padding="xl" radius="lg" withBorder>
            <Stack gap="md">
              <Stack gap={4}>
                <Box style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <IconShieldLock size={18} stroke={1.8} />
                  <Title order={3} fz={19} fw={700} lts="-0.02em">
                    Admin Portal
                  </Title>
                </Box>
                <Text fz={13} c="dimmed">
                  Sign in with an administrator account to continue.
                </Text>
              </Stack>

              {authError && (
                <Alert
                  color="red"
                  variant="light"
                  radius="md"
                  icon={<IconAlertCircle size={16} />}
                  title={authError.message}
                />
              )}

              <form onSubmit={handleSubmit} noValidate>
                <Stack gap="sm">
                  <TextInput
                    label="Admin email"
                    placeholder="admin@edunexa.ai"
                    type="email"
                    autoComplete="email"
                    leftSection={<IconMail size={16} />}
                    {...form.getInputProps("email")}
                  />

                  <PasswordInput
                    label="Password"
                    placeholder="••••••••••"
                    autoComplete="current-password"
                    leftSection={<IconLock size={16} />}
                    {...form.getInputProps("password")}
                  />

                  <Button type="submit" fullWidth mt="xs" loading={submitting}>
                    Sign in to Admin Portal
                  </Button>
                </Stack>
              </form>
            </Stack>
          </Card>
        </Stack>
      </Box>
    </Center>
  );
}
