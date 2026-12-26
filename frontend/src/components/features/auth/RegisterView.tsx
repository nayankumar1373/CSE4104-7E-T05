"use client";

import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconCheck, IconCircle, IconLock, IconMail, IconUser } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthSplitShell } from "@/components/features/auth/AuthSplitShell";
import { register } from "@/services/auth.service";
import { refreshUsageFromBackend, signIn } from "@/stores/session";
import { clearWorkspaceState, hydrateWorkspaceFromBackend } from "@/stores/workspace";

export function RegisterView() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      name: "",
      email: "",
      password: "",
      terms: false,
    },
    validate: {
      name: (v) => (v.trim().length >= 2 ? null : "Enter your full name"),
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : "Enter a valid email address"),
      password: (v) => {
        if (v.length < 8) return "Password must be at least 8 characters";
        if (!(/[A-Za-z]/.test(v) && /\d/.test(v))) return "Include at least one letter and one number";
        return null;
      },
      terms: (v) => (v ? null : "Please accept the Terms and Privacy Policy"),
    },
  });

  const pw = form.values.password;
  const hasMinLen = pw.length >= 8;
  const hasLetterAndNum = /[A-Za-z]/.test(pw) && /\d/.test(pw);

  const handleSubmit = form.onSubmit(async (values) => {
    setErrorMsg(null);
    setSubmitting(true);
    const res = await register({
      name: values.name,
      email: values.email,
      password: values.password,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    clearWorkspaceState();
    signIn(res.data);
    void refreshUsageFromBackend();
    void hydrateWorkspaceFromBackend(res.data.name);
    notifications.show({
      title: "Account created",
      message: "Welcome to EduNexa AI! Your Free workspace is ready.",
      color: "teal",
    });
    router.push("/dashboard");
  });

  return (
    <AuthSplitShell headline="Create your free study workspace.">
      <Stack gap="md">
        <div>
          <Title order={2} fz={26} fw={800} lts={-0.4}>
            Create account
          </Title>
          <Text c="dimmed" fz="sm" mt={4}>
            Start studying with your own documents for free.
          </Text>
        </div>

        {errorMsg && (
          <Alert color="red" variant="light" radius="md" icon={<IconAlertCircle size={18} />}>
            {errorMsg}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label="Full name"
              placeholder="Your full name"
              autoComplete="name"
              leftSection={<IconUser size={16} />}
              {...form.getInputProps("name")}
            />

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
              autoComplete="new-password"
              leftSection={<IconLock size={16} />}
              {...form.getInputProps("password")}
            />

            <Stack gap={4} mt={2}>
              <PasswordRule met={hasMinLen} label="At least 8 characters" />
              <PasswordRule met={hasLetterAndNum} label="Contains a letter and a number" />
            </Stack>

            <Checkbox
              mt={4}
              size="xs"
              label="I agree to the Terms and Privacy Policy"
              {...form.getInputProps("terms", { type: "checkbox" })}
            />

            <Button type="submit" size="md" fullWidth mt={4} loading={submitting}>
              Create account
            </Button>
          </Stack>
        </form>

        <Text ta="center" fz="sm" c="dimmed">
          Already have an account?{" "}
          <Anchor component={Link} href="/login" fw={600}>
            Log in
          </Anchor>
        </Text>
      </Stack>
    </AuthSplitShell>
  );
}

function PasswordRule({ met, label }: { met: boolean; label: string }) {
  return (
    <Group gap={6} wrap="nowrap">
      {met ? (
        <IconCheck size={14} color="var(--app-ok)" />
      ) : (
        <IconCircle size={12} color="var(--mantine-color-dimmed)" />
      )}
      <Text fz="xs" c={met ? "teal" : "dimmed"} fw={500}>
        {label}
      </Text>
    </Group>
  );
}
