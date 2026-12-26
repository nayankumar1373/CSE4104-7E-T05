"use client";

import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Code,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconLock,
  IconMail,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthSplitShell } from "@/components/features/auth/AuthSplitShell";
import { setAuthToken } from "@/lib/api-client";
import { login, logoutFromBackend } from "@/services/auth.service";
import { refreshUsageFromBackend, signIn } from "@/stores/session";
import { clearWorkspaceState, hydrateWorkspaceFromBackend } from "@/stores/workspace";
import type { ApiError } from "@/types";

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<ApiError | null>(null);

  const form = useForm({
    initialValues: {
      email: "",
      password: "",
      remember: true,
    },
    validate: {
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : "Enter a valid email address"),
      password: (v) => (v.length >= 1 ? null : "Enter your password"),
    },
  });

  const completeLogin = (role: "student" | "admin", name: string) => {
    const nextParam = searchParams.get("next");
    const safeNext =
      nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : null;
    notifications.show({
      title: `Welcome back, ${name.split(" ")[0]}`,
      message:
        role === "admin" ? "Redirecting to the Admin Panel…" : "Opening your study workspace…",
      color: "teal",
    });
    if (role === "admin") {
      router.push(safeNext?.startsWith("/admin") ? safeNext : "/admin");
    } else {
      router.push(safeNext && !safeNext.startsWith("/admin") ? safeNext : "/dashboard");
    }
  };

  const handleSubmit = form.onSubmit(async (values) => {
    setAuthError(null);
    setSubmitting(true);
    const res = await login(values);
    setSubmitting(false);
    if (!res.ok) {
      setAuthError(res.error);
      return;
    }
    if (res.data.role === "admin") {
      await logoutFromBackend();
      setAuthToken(null);
      setAuthError({
        status: 403,
        code: "ADMIN_PORTAL_ONLY",
        message: "Admin accounts must sign in through the /admin portal.",
      });
      return;
    }
    clearWorkspaceState();
    signIn(res.data);
    void refreshUsageFromBackend();
    void hydrateWorkspaceFromBackend(res.data.name);
    completeLogin(res.data.role, res.data.name);
  });

  return (
    <AuthSplitShell headline="Welcome back. Pick up where you stopped.">
      <Stack gap="md">
        <div>
          <Title order={2} fz={26} fw={800} lts={-0.4}>
            Log in
          </Title>
          <Text c="dimmed" fz="sm" mt={4}>
            Sign in with your EduNexa email and password.
          </Text>
        </div>

        {authError && (
          <Alert
            color="red"
            variant="light"
            radius="md"
            icon={<IconAlertCircle size={18} />}
            title={authError.message}
          >
            <Stack gap={6}>
              <Text fz="xs">
                Please check your details and try again. You can also{" "}
                <Anchor component={Link} href="/forgot-password" fz="xs" fw={600}>
                  reset your password
                </Anchor>
                .
              </Text>
              <Group gap="xs">
                <Code fz="xs">
                  API: {authError.status} {authError.code}
                </Code>
              </Group>
            </Stack>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label="Email address"
              placeholder="you@edunexa.ai"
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

            <Group justify="space-between" my={4}>
              <Checkbox
                label="Remember me"
                size="xs"
                {...form.getInputProps("remember", { type: "checkbox" })}
              />
              <Anchor component={Link} href="/forgot-password" fz="xs" fw={600}>
                Forgot password?
              </Anchor>
            </Group>

            <Button type="submit" size="md" fullWidth loading={submitting}>
              Log in
            </Button>
          </Stack>
        </form>

        <Text ta="center" fz="sm" c="dimmed">
          New here?{" "}
          <Anchor component={Link} href="/register" fw={600}>
            Create an account
          </Anchor>
        </Text>
      </Stack>
    </AuthSplitShell>
  );
}
