"use client";

import {
  Avatar,
  Button,
  Card,
  Grid,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconCrown,
  IconLock,
  IconLogout,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { getAvatarUrl, initials } from "@/lib/format";
import { getPlan } from "@/mock/accounts";
import { deleteAccountFromBackend, signOut, updateProfile, useSession } from "@/stores/session";
import { clearWorkspaceState } from "@/stores/workspace";

const avatarOptions = Array.from({ length: 10 }, (_, i) => `/avatars/avatar-${i + 1}.png`);

function splitFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", middle: "", last: "" };
  if (parts.length === 1) return { first: parts[0], middle: "", last: "" };
  if (parts.length === 2) return { first: parts[0], middle: "", last: parts[1] };
  return {
    first: parts[0],
    middle: parts.slice(1, -1).join(" "),
    last: parts[parts.length - 1],
  };
}

export function ProfileView() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const usage = useSession((s) => s.usage);

  const baseParts = splitFullName(user?.name ?? "");
  const [nameDraft, setNameDraft] = useState<{ first: string; middle: string; last: string } | null>(
    null,
  );
  const firstNameValue = nameDraft?.first ?? baseParts.first;
  const middleNameValue = nameDraft?.middle ?? baseParts.middle;
  const lastNameValue = nameDraft?.last ?? baseParts.last;
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [avatarOpened, avatarHandlers] = useDisclosure(false);
  const [deleteOpened, deleteHandlers] = useDisclosure(false);

  const combinedName = [firstNameValue, middleNameValue, lastNameValue]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

  const plan = getPlan(user?.plan ?? "free");
  const currentAvatar = getAvatarUrl(user?.email ?? "student", user?.avatarUrl);

  const handleSelectAvatar = async (url: string) => {
    avatarHandlers.close();
    const res = await updateProfile({ avatarUrl: url });
    if (!res.ok) {
      notifications.show({
        title: "Could not save avatar",
        message: res.error || "Please try again.",
        color: "red",
      });
      return;
    }
    notifications.show({
      title: "Avatar updated",
      message: "Your new avatar is saved to your account.",
      color: "teal",
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (combinedName.length < 2) {
      notifications.show({
        title: "Name too short",
        message: "Please enter at least 2 characters for your name.",
        color: "red",
      });
      return;
    }
    setSaving(true);
    const res = await updateProfile({ name: combinedName });
    setSaving(false);
    if (!res.ok) {
      notifications.show({
        title: "Could not save profile",
        message: res.error || "Please try again.",
        color: "red",
      });
      return;
    }
    setNameDraft(null);
    notifications.show({
      title: "Profile saved",
      message: "Your display name has been updated across your workspace.",
      color: "teal",
    });
  };

  return (
    <Stack gap="lg">
      <PageHeader title="Profile" />

      <Grid gap="md" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card>
            <form onSubmit={handleSaveProfile}>
              <Stack gap="md">
                <Text fw={700} fz="md">
                  Personal details
                </Text>

                <Group gap="lg" align="center" wrap="wrap">
                  <Avatar
                    src={currentAvatar}
                    size={80}
                    radius="xl"
                    color="brand"
                    variant="filled"
                  >
                    {initials(combinedName || user?.name || "NK")}
                  </Avatar>

                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<IconPencil size={14} />}
                    onClick={avatarHandlers.open}
                  >
                    Change avatar
                  </Button>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
                  <TextInput
                    label="First name"
                    value={firstNameValue}
                    onChange={(e) =>
                      setNameDraft({
                        first: e.currentTarget.value,
                        middle: middleNameValue,
                        last: lastNameValue,
                      })
                    }
                    required
                  />
                  <TextInput
                    label="Middle name"
                    placeholder="Optional"
                    value={middleNameValue}
                    onChange={(e) =>
                      setNameDraft({
                        first: firstNameValue,
                        middle: e.currentTarget.value,
                        last: lastNameValue,
                      })
                    }
                  />
                  <TextInput
                    label="Last name"
                    value={lastNameValue}
                    onChange={(e) =>
                      setNameDraft({
                        first: firstNameValue,
                        middle: middleNameValue,
                        last: e.currentTarget.value,
                      })
                    }
                  />
                </SimpleGrid>

                <TextInput
                  label="Email address"
                  value={user?.email ?? ""}
                  disabled
                  leftSection={<IconLock size={15} />}
                />

                <div>
                  <Button type="submit" loading={saving}>
                    Save changes
                  </Button>
                </div>
              </Stack>
            </form>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="md">
            <Card>
              <Stack gap="md">
                <Text fw={700} fz="md">
                  Your plan
                </Text>
                <Group gap="sm" wrap="nowrap">
                  <ThemeIcon size={38} radius="md" color="brand" variant="light">
                    <IconCrown size={18} />
                  </ThemeIcon>
                  <div>
                    <Text fw={700} fz="sm">
                      {plan.name} plan
                    </Text>
                    <Text fz="xs" c="dimmed">
                      {usage.limit >= 999999
                        ? `${usage.used} AI requests used today · Unlimited`
                        : `${usage.used} of ${usage.limit} AI requests used today`}
                    </Text>
                  </div>
                </Group>
                <Button component={Link} href="/plans" variant="light" fullWidth>
                  View plans
                </Button>
              </Stack>
            </Card>

            <Card>
              <Stack gap="sm">
                <Text fw={700} fz="md">
                  Account
                </Text>
                <Button
                  variant="default"
                  fullWidth
                  leftSection={<IconLogout size={16} />}
                  onClick={() => {
                    clearWorkspaceState();
                    signOut();
                    router.push("/login");
                  }}
                >
                  Log out
                </Button>
                <Button
                  color="red"
                  variant="light"
                  fullWidth
                  leftSection={<IconTrash size={16} />}
                  style={{ border: "1px solid rgba(239, 68, 68, 0.22)" }}
                  onClick={deleteHandlers.open}
                >
                  Delete account
                </Button>
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>

      <Modal
        opened={avatarOpened}
        onClose={avatarHandlers.close}
        title="Choose an avatar"
        size="md"
      >
        <SimpleGrid cols={5} spacing="md" py="xs">
          {avatarOptions.map((url, idx) => {
            const selected = currentAvatar === url;
            return (
              <UnstyledButton
                key={url}
                onClick={() => handleSelectAvatar(url)}
                aria-label={`Select avatar ${idx + 1}`}
                style={{
                  display: "grid",
                  placeItems: "center",
                  padding: 4,
                  borderRadius: "999px",
                  border: selected ? "2.5px solid #4F46E5" : "2.5px solid transparent",
                  transition: "border-color 120ms ease",
                }}
              >
                <Avatar src={url} size={64} radius="xl" />
              </UnstyledButton>
            );
          })}
        </SimpleGrid>
      </Modal>

      <Modal
        opened={deleteOpened}
        onClose={deleteHandlers.close}
        title="Delete your account?"
        size="sm"
      >
        <Stack gap="md">
          <Text fz="sm" c="dimmed">
            This permanently deletes your documents, flashcard sets, notes, quiz history and streak.
            This action cannot be undone.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={deleteHandlers.close}>
              Cancel
            </Button>
            <Button
              color="red"
              loading={deleting}
              onClick={async () => {
                setDeleting(true);
                const res = await deleteAccountFromBackend();
                setDeleting(false);
                if (!res.ok) {
                  notifications.show({
                    title: "Could not delete account",
                    message: res.error || "Please try again.",
                    color: "red",
                  });
                  return;
                }
                deleteHandlers.close();
                clearWorkspaceState();
                notifications.show({
                  title: "Account deleted",
                  message: "Your account has been removed.",
                });
                router.push("/");
              }}
            >
              Yes, delete account
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
