"use client";

import {
  Alert,
  Button,
  Card,
  Divider,
  Group,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconCheck,
  IconCircle,
  IconLock,
  IconMoon,
  IconSun,
} from "@tabler/icons-react";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { changePassword } from "@/services/auth.service";
import { setWeeklyGoal, syncThemeToBackend, useSession } from "@/stores/session";

export function SettingsView() {
  const user = useSession((s) => s.user);
  const weeklyGoal = useSession((s) => s.weeklyGoal);
  const { setColorScheme } = useMantineColorScheme();
  const computedScheme = useComputedColorScheme("light", { getInitialValueInEffect: true });

  const [submitting, setSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
    validate: {
      currentPassword: (v) => (v.length > 0 ? null : "Enter your current password"),
      newPassword: (v, values) => {
        if (v.length < 8) return "Password must be at least 8 characters";
        if (!(/[A-Za-z]/.test(v) && /\d/.test(v))) {
          return "Include at least one letter and one number";
        }
        if (v === values.currentPassword) {
          return "New password must be different from your current password";
        }
        return null;
      },
      confirmPassword: (v, values) => (v === values.newPassword ? null : "Passwords do not match"),
    },
  });

  const newPw = form.values.newPassword;
  const hasMinLen = newPw.length >= 8;
  const hasLetterAndNum = /[A-Za-z]/.test(newPw) && /\d/.test(newPw);

  const handleChangePassword = form.onSubmit(async (values) => {
    setPasswordError(null);
    setSubmitting(true);
    const res = await changePassword(user?.email ?? "", {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    setSubmitting(false);

    if (!res.ok) {
      setPasswordError(res.error.message);
      return;
    }

    form.reset();
    notifications.show({
      title: "Password updated",
      message: "Your password has been changed successfully.",
      color: "teal",
    });
  });

  return (
    <Stack gap="lg" maw={760}>
      <PageHeader title="Settings" />

      <Card>
        <Stack gap="md">
          <Text fw={700} fz="md">
            Preferences
          </Text>

          <Group justify="space-between" wrap="wrap" gap="sm">
            <div>
              <Text fw={600} fz="sm">
                Theme
              </Text>
              <Text fz="xs" c="dimmed">
                Switch between light and dark appearance
              </Text>
            </div>

            <SegmentedControl
              value={computedScheme}
              onChange={(v) => {
                const next = v as "light" | "dark";
                setColorScheme(next);
                syncThemeToBackend(next);
              }}
              data={[
                {
                  value: "light",
                  label: (
                    <Group gap={6} wrap="nowrap">
                      <IconSun size={14} />
                      <span>Light</span>
                    </Group>
                  ),
                },
                {
                  value: "dark",
                  label: (
                    <Group gap={6} wrap="nowrap">
                      <IconMoon size={14} />
                      <span>Dark</span>
                    </Group>
                  ),
                },
              ]}
            />
          </Group>

          <Divider />

          <Group justify="space-between" wrap="wrap" gap="sm">
            <div>
              <Text fw={600} fz="sm">
                Weekly study goal
              </Text>
              <Text fz="xs" c="dimmed">
                Activities per week shown on your dashboard
              </Text>
            </div>

            <Select
              w={170}
              value={String(weeklyGoal)}
              onChange={(v) => {
                if (!v) return;
                setWeeklyGoal(Number(v));
                notifications.show({
                  title: "Weekly goal updated",
                  message: `Goal set to ${v} activities per week.`,
                  color: "teal",
                });
              }}
              data={[
                { value: "5", label: "5 activities" },
                { value: "10", label: "10 activities" },
                { value: "15", label: "15 activities" },
                { value: "20", label: "20 activities" },
              ]}
            />
          </Group>
        </Stack>
      </Card>

      <Card>
        <form onSubmit={handleChangePassword} noValidate>
          <Stack gap="md">
            <div>
              <Text fw={700} fz="md">
                Change password
              </Text>
              <Text fz="xs" c="dimmed">
                Update the password you use to sign in to your account
              </Text>
            </div>

            {passwordError && (
              <Alert color="red" variant="light" radius="md" icon={<IconAlertCircle size={18} />}>
                {passwordError}
              </Alert>
            )}

            <PasswordInput
              label="Current password"
              placeholder="Enter your current password"
              autoComplete="current-password"
              leftSection={<IconLock size={16} />}
              {...form.getInputProps("currentPassword")}
            />

            <PasswordInput
              label="New password"
              placeholder="Enter a new password"
              autoComplete="new-password"
              leftSection={<IconLock size={16} />}
              {...form.getInputProps("newPassword")}
            />

            <PasswordInput
              label="Confirm new password"
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              leftSection={<IconLock size={16} />}
              {...form.getInputProps("confirmPassword")}
            />

            <Stack gap={4}>
              <PasswordRule met={hasMinLen} label="At least 8 characters" />
              <PasswordRule met={hasLetterAndNum} label="Contains a letter and a number" />
            </Stack>

            <div>
              <Button type="submit" loading={submitting}>
                Update password
              </Button>
            </div>
          </Stack>
        </form>
      </Card>

      <Card>
        <Stack gap="xs">
          <Text fw={700} fz="md">
            Privacy
          </Text>
          <Text fz="sm" c="dimmed">
            Your uploaded documents, notes, and chats are private and used only to answer your
            study requests.
          </Text>
        </Stack>
      </Card>
    </Stack>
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
