"use client";

import { Alert, Anchor, Button, Group, PasswordInput, Stack, Text, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconAlertCircle, IconArrowLeft, IconCheck, IconLock } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthSplitShell } from "@/components/features/auth/AuthSplitShell";
import { resetPasswordWithToken } from "@/services/auth.service";

export function ResetPasswordView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const form = useForm({
    initialValues: {
      password: "",
      confirm: "",
    },
    validate: {
      password: (v) => {
        if (v.length < 8) return "Password must be at least 8 characters";
        if (!(/[A-Za-z]/.test(v) && /\d/.test(v))) return "Include at least one letter and one number";
        return null;
      },
      confirm: (v, values) => (v === values.password ? null : "Passwords do not match"),
    },
  });

  const handleSubmit = form.onSubmit(async (values) => {
    if (!token) {
      setErrorMsg("This reset link is missing a token. Request a new password reset link.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    const res = await resetPasswordWithToken(token, values.password);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setDone(true);
  });

  return (
    <AuthSplitShell headline="Set a new password for your account.">
      <Stack gap="md">
        <Group>
          <Anchor component={Link} href="/login" fz="xs" fw={600}>
            <Group gap={6} wrap="nowrap">
              <IconArrowLeft size={14} />
              <span>Back to log in</span>
            </Group>
          </Anchor>
        </Group>

        <div>
          <Title order={2} fz={26} fw={800} lts={-0.4}>
            Choose a new password
          </Title>
          <Text c="dimmed" fz="sm" mt={4}>
            Enter a strong new password with at least 8 characters, including a letter and a number.
          </Text>
        </div>

        {!token && (
          <Alert color="red" variant="light" radius="md" icon={<IconAlertCircle size={18} />}>
            Invalid or incomplete reset link. Please request a new one from{" "}
            <Anchor component={Link} href="/forgot-password" fw={600} fz="xs">
              Forgot password
            </Anchor>
            .
          </Alert>
        )}

        {errorMsg && (
          <Alert color="red" variant="light" radius="md" icon={<IconAlertCircle size={18} />}>
            {errorMsg}
          </Alert>
        )}

        {done ? (
          <Alert
            color="teal"
            variant="light"
            radius="md"
            icon={<IconCheck size={18} />}
            title="Password updated"
          >
            <Stack gap="xs">
              <Text fz="xs">Your password has been changed. You can now sign in with it.</Text>
              <Button size="xs" w="fit-content" onClick={() => router.push("/login")}>
                Go to log in
              </Button>
            </Stack>
          </Alert>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <Stack gap="sm">
              <PasswordInput
                label="New password"
                placeholder="••••••••••"
                autoComplete="new-password"
                leftSection={<IconLock size={16} />}
                {...form.getInputProps("password")}
              />
              <PasswordInput
                label="Confirm new password"
                placeholder="••••••••••"
                autoComplete="new-password"
                leftSection={<IconLock size={16} />}
                {...form.getInputProps("confirm")}
              />
              <Button type="submit" size="md" fullWidth mt={4} loading={submitting} disabled={!token}>
                Update password
              </Button>
            </Stack>
          </form>
        )}
      </Stack>
    </AuthSplitShell>
  );
}
