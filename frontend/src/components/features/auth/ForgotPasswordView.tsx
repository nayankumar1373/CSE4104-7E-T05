"use client";

import { Alert, Anchor, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconAlertCircle, IconArrowLeft, IconCheck, IconMail } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { AuthSplitShell } from "@/components/features/auth/AuthSplitShell";
import { requestPasswordReset } from "@/services/auth.service";

export function ForgotPasswordView() {
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      email: "",
    },
    validate: {
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : "Enter a valid email address"),
    },
  });

  const handleSubmit = form.onSubmit(async (values) => {
    setErrorMsg(null);
    setSentTo(null);
    setSubmitting(true);
    const res = await requestPasswordReset(values.email);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setSentTo(res.data.email);
  });

  return (
    <AuthSplitShell headline="Forgot your password? It happens.">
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
            Reset password
          </Title>
          <Text c="dimmed" fz="sm" mt={4}>
            Enter your email. We will send a link to set a new password.
          </Text>
        </div>

        {errorMsg && (
          <Alert color="red" variant="light" radius="md" icon={<IconAlertCircle size={18} />}>
            {errorMsg}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="md">
            <TextInput
              label="Email address"
              placeholder="you@edunexa.ai"
              type="email"
              autoComplete="email"
              leftSection={<IconMail size={16} />}
              {...form.getInputProps("email")}
            />

            <Button type="submit" size="md" fullWidth loading={submitting}>
              Send reset link
            </Button>
          </Stack>
        </form>

        {sentTo && (
          <Alert
            color="teal"
            variant="light"
            radius="md"
            icon={<IconCheck size={18} />}
            title="Check your inbox."
          >
            <Text fz="xs">
              If an account exists for this email, a reset link has been sent. The link expires in
              30 minutes.
            </Text>
          </Alert>
        )}
      </Stack>
    </AuthSplitShell>
  );
}
