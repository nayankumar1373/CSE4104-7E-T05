"use client";

import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Pagination,
  ScrollArea,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconSearch } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { getAvatarUrl, initials } from "@/lib/format";
import {
  fetchAdminUsersApi,
  updateAdminUserPlanApi,
  updateAdminUserStatusApi,
} from "@/services/admin.service";
import type { AccountStatus, AdminUserRow } from "@/types";

const PAGE_SIZE = 10;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AdminPlanFilter = "all" | "Free" | "Pro" | "Tester";

export function AdminUsersView() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | AccountStatus>("all");
  const [planFilter, setPlanFilter] = useState<AdminPlanFilter>("all");
  const [page, setPage] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [pendingUser, setPendingUser] = useState<AdminUserRow | null>(null);
  const [loading, setLoading] = useState(() => hasAuthToken());
  const [updating, setUpdating] = useState(false);
  const [changingPlanId, setChangingPlanId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!hasAuthToken()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true);
        setErrorMsg(null);
        const res = await fetchAdminUsersApi({
          q: query.trim() || undefined,
          status: statusFilter === "all" ? undefined : statusFilter,
          plan: planFilter === "all" ? undefined : planFilter,
          role: "student",
          page,
          limit: PAGE_SIZE,
        });
        if (cancelled) return;
        setLoading(false);
        if (res.ok) {
          setUsers(res.data.data);
          setTotalUsers(res.data.total);
          setTotalPages(res.data.totalPages);
        } else if (res.error.status !== 0) {
          setErrorMsg(res.error.message);
        }
      })();
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, statusFilter, planFilter, page]);

  const safePage = Math.min(page, totalPages);
  const visible = users;

  const handlePlanChange = async (u: AdminUserRow, nextPlan: "Free" | "Pro" | "Tester") => {
    if ((u.planName ?? "Free") === nextPlan) return;
    setChangingPlanId(u.id);
    const res = await updateAdminUserPlanApi(u.id, nextPlan);
    setChangingPlanId(null);
    if (!res.ok) {
      notifications.show({
        title: "Could not change plan",
        message: res.error.message,
        color: "red",
      });
      return;
    }
    setUsers((prev) =>
      prev.map((row) =>
        row.id === u.id
          ? {
              ...row,
              planName: nextPlan,
              plan: nextPlan === "Pro" || nextPlan === "Tester" ? "pro" : "free",
            }
          : row,
      ),
    );
    notifications.show({
      title: "Plan updated",
      message: `${u.name} is now on the ${nextPlan} plan.`,
      color: "teal",
    });
  };

  const confirmToggleStatus = async () => {
    if (!pendingUser) return;
    const target = pendingUser;
    const nextStatus: AccountStatus = target.status === "active" ? "suspended" : "active";

    if (hasAuthToken() && UUID_RE.test(target.id)) {
      setUpdating(true);
      const res = await updateAdminUserStatusApi(target.id, nextStatus);
      setUpdating(false);
      if (!res.ok && res.error.status !== 0) {
        notifications.show({
          title: "Could not update status",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    setUsers((prev) =>
      prev.map((u) =>
        u.id === target.id
          ? {
              ...u,
              status: nextStatus,
              requests7d: nextStatus === "suspended" ? 0 : u.requests7d,
            }
          : u,
      ),
    );
    notifications.show({
      title: nextStatus === "suspended" ? "User suspended" : "User re-activated",
      message: `${target.name} is now ${nextStatus}.`,
      color: nextStatus === "suspended" ? "yellow" : "teal",
    });
    setPendingUser(null);
  };

  return (
    <Stack gap="lg">
      <PageHeader title="User management" actions={loading ? <Loader size="xs" /> : undefined} />

      {errorMsg && (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Could not load users">
          {errorMsg}
        </Alert>
      )}

      <Card p={0}>
        {/* Filter toolbar */}
        <Group p="md" gap="sm" wrap="wrap" style={{ borderBottom: "1px solid var(--app-border)" }}>
          <TextInput
            style={{ flex: "1 1 240px" }}
            placeholder="Search by name or email"
            leftSection={<IconSearch size={16} />}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              setPage(1);
            }}
          />

          <SegmentedControl
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v as "all" | AccountStatus);
              setPage(1);
            }}
            data={[
              { label: "All", value: "all" },
              { label: "Active", value: "active" },
              { label: "Suspended", value: "suspended" },
            ]}
          />

          <SegmentedControl
            value={planFilter}
            onChange={(v) => {
              setPlanFilter(v as AdminPlanFilter);
              setPage(1);
            }}
            data={[
              { label: "Any plan", value: "all" },
              { label: "Free", value: "Free" },
              { label: "Pro", value: "Pro" },
              { label: "Tester", value: "Tester" },
            ]}
          />
        </Group>

        <ScrollArea>
          <Table miw={740}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th pl="lg">User</Table.Th>
                <Table.Th>Plan</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Joined</Table.Th>
                <Table.Th>AI requests (7d)</Table.Th>
                <Table.Th pr="lg" ta="right">
                  Actions
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {loading && visible.length === 0 ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <Table.Tr key={idx}>
                    <Table.Td colSpan={6} py="sm">
                      <Skeleton height={34} radius="sm" />
                    </Table.Td>
                  </Table.Tr>
                ))
              ) : visible.length === 0 ? (
                <Table.Tr>
                  <Table.Td colSpan={6} py="xl">
                    <Text ta="center" fz="sm" c="dimmed">
                      No students match the current search or filters.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                visible.map((u) => {
                  const isSuspended = u.status === "suspended";
                  const displayPlan = u.planName ?? (u.plan === "pro" ? "Pro" : "Free");
                  return (
                    <Table.Tr key={u.id}>
                      <Table.Td pl="lg">
                        <Group gap="sm" wrap="nowrap">
                          <Avatar
                            src={getAvatarUrl(u.email, u.avatarUrl)}
                            color="brand"
                            variant="filled"
                            radius="xl"
                            size={34}
                          >
                            {initials(u.name)}
                          </Avatar>
                          <div>
                            <Text fz="sm" fw={700}>
                              {u.name}
                            </Text>
                            <Text fz="xs" c="dimmed">
                              {u.email}
                            </Text>
                          </div>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Select
                          size="xs"
                          w={104}
                          value={displayPlan}
                          disabled={changingPlanId === u.id || u.role === "admin"}
                          onChange={(val) => {
                            if (val === "Free" || val === "Pro" || val === "Tester") {
                              void handlePlanChange(u, val);
                            }
                          }}
                          data={[
                            { value: "Free", label: "Free" },
                            { value: "Pro", label: "Pro" },
                            { value: "Tester", label: "Tester" },
                          ]}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Badge color={isSuspended ? "red" : "teal"} variant="light">
                          {isSuspended ? "Suspended" : "Active"}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="sm">{u.joinedAt}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="sm">{u.requests7d}</Text>
                      </Table.Td>
                      <Table.Td pr="lg" ta="right">
                        {u.role === "admin" ? (
                          <Badge color="gray" variant="light">
                            Admin
                          </Badge>
                        ) : (
                          <Button
                            size="xs"
                            variant={isSuspended ? "filled" : "default"}
                            color={isSuspended ? "brand" : undefined}
                            onClick={() => setPendingUser(u)}
                          >
                            {isSuspended ? "Re-activate" : "Suspend"}
                          </Button>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })
              )}
            </Table.Tbody>
          </Table>
        </ScrollArea>

        <Group
          p="md"
          justify="space-between"
          wrap="wrap"
          style={{ borderTop: "1px solid var(--app-border)" }}
        >
          <Text fz="xs" c="dimmed">
            Showing {visible.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {(safePage - 1) * PAGE_SIZE + visible.length} of {totalUsers} matching students
          </Text>
          <Pagination total={totalPages} value={safePage} onChange={setPage} size="sm" />
        </Group>
      </Card>

      <Modal
        opened={Boolean(pendingUser)}
        onClose={() => setPendingUser(null)}
        title={
          pendingUser?.status === "active" ? "Suspend account?" : "Re-activate account?"
        }
        size="sm"
      >
        {pendingUser && (
          <Stack gap="md">
            <Text fz="sm" c="dimmed">
              {pendingUser.status === "active"
                ? `Suspending ${pendingUser.name} (${pendingUser.email}) blocks sign-in and AI requests until re-activated.`
                : `Re-activating ${pendingUser.name} (${pendingUser.email}) restores workspace access immediately.`}
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setPendingUser(null)}>
                Cancel
              </Button>
              <Button
                color={pendingUser.status === "active" ? "red" : "teal"}
                loading={updating}
                onClick={() => void confirmToggleStatus()}
              >
                {pendingUser.status === "active" ? "Suspend user" : "Re-activate user"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
