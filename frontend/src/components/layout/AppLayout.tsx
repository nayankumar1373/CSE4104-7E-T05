"use client";

import {
  ActionIcon,
  AppShell,
  Autocomplete,
  Avatar,
  Badge,
  Box,
  Burger,
  Divider,
  Group,
  Indicator,
  Menu,
  Modal,
  Popover,
  ScrollArea,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure, useHotkeys } from "@mantine/hooks";
import {
  IconBell,
  IconBellOff,
  IconChecks,
  IconCrown,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconReceipt,
  IconSearch,
  IconSettings,
  IconShieldLock,
  IconTrash,
  IconUserCircle,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/common/Logo";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import {
  adminNav,
  isActive,
  mobileTabs,
  studentNav,
  type NavItem,
  type NavSection,
} from "@/config/navigation";
import { hasAuthToken } from "@/lib/api-client";
import { firstName, getAvatarUrl, greeting, initials } from "@/lib/format";
import { searchIndex } from "@/mock/shell";
import { signOut, syncSessionFromBackend, useSession } from "@/stores/session";
import { clearWorkspaceState, hydrateWorkspaceFromBackend, useWorkspace } from "@/stores/workspace";
import { FullPageLoader } from "@/components/common/FullPageLoader";
import { AdminLoginView } from "@/components/features/admin/AdminLoginView";
import classes from "./AppLayout.module.css";

type Variant = "student" | "admin";

export function AppLayout({ variant, children }: { variant: Variant; children: React.ReactNode }) {
  const [opened, { toggle, close }] = useDisclosure(false);
  const [railCollapsed, { toggle: toggleRail }] = useDisclosure(false);
  const [searchOpened, searchHandlers] = useDisclosure(false);
  const [timeGreeting, setTimeGreeting] = useState(() => greeting());
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useSession((s) => s.hydrated);
  const user = useSession((s) => s.user);

  useHotkeys([["mod+K", () => searchHandlers.open()]]);

  useEffect(() => {
    const update = () => setTimeGreeting(greeting());
    update();
    const id = window.setInterval(update, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!hydrated || !user || !hasAuthToken()) return;
    void syncSessionFromBackend();
    if (variant === "student") {
      void hydrateWorkspaceFromBackend(user.name);
    }
  }, [hydrated, user?.id, variant]); // eslint-disable-line react-hooks/exhaustive-deps

  // Client-side route guard:
  // - Admin portal (/admin*) is strictly isolated: unauthenticated or non-admin visitors see AdminLoginView directly on /admin.
  // - Student workspace requires a student JWT session; admins are redirected to /admin.
  const isAuthedAdmin = Boolean(user && hasAuthToken() && user.role === "admin");
  const isAuthedStudent = Boolean(user && hasAuthToken() && user.role === "student");
  const blockedStudent = hydrated && variant === "student" && !isAuthedStudent;

  useEffect(() => {
    if (!hydrated || variant !== "student") return;
    if (!user || !hasAuthToken()) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (user.role === "admin") {
      router.replace("/admin");
    }
  }, [hydrated, user, variant, router, pathname]);

  if (!hydrated) return <FullPageLoader />;
  if (variant === "admin" && !isAuthedAdmin) return <AdminLoginView />;
  if (blockedStudent || !user) return <FullPageLoader />;

  const sections = variant === "admin" ? adminNav : studentNav;
  const headerGreeting =
    variant === "admin" ? "Admin Console" : `${timeGreeting}, ${firstName(user.name)}`;

  return (
    <AppShell
      layout="alt"
      className={classes.shellBg}
      withBorder={false}
      transitionDuration={220}
      transitionTimingFunction="cubic-bezier(0.2, 0, 0, 1)"
      header={{ height: 56 }}
      navbar={{ width: railCollapsed ? 68 : 244, breakpoint: "md", collapsed: { mobile: !opened } }}
      footer={variant === "student" ? { height: { base: 64, md: 0 } } : undefined}
      padding={0}
    >
      <AppShell.Header className={classes.header}>
        <Box h="100%" px={{ base: "sm", sm: "md", md: 24 }}>
          <Group h="100%" maw={1280} mx="auto" w="100%" gap={0} wrap="nowrap">
            <Group gap="sm" hiddenFrom="md" wrap="nowrap">
              <Burger opened={opened} onClick={toggle} size="sm" aria-label="Open navigation" />
              <Logo href={variant === "admin" ? "/admin" : "/dashboard"} size="sm" />
            </Group>
            <Text
              visibleFrom="md"
              fw={600}
              fz={20}
              lts="-0.03em"
              c="var(--mantine-color-text)"
              style={{
                fontFamily: "var(--font-display), sans-serif",
              }}
            >
              {headerGreeting}
            </Text>
            <Group gap={10} ml="auto" wrap="nowrap">
              {variant === "student" && (
                <UnstyledButton
                  className={classes.searchTrigger}
                  onClick={searchHandlers.open}
                  aria-label="Search workspace"
                >
                  <IconSearch size={15} stroke={1.8} className={classes.searchTriggerIcon} />
                  <Text fz={13} c="dimmed" visibleFrom="sm" style={{ flex: 1, textAlign: "left" }}>
                    Search…
                  </Text>
                  <span className={classes.searchKbd}>⌘K</span>
                </UnstyledButton>
              )}
              <ThemeToggle size={34} />
              {variant === "student" && <NotificationsBell />}
              <UserMenu variant={variant} />
            </Group>
          </Group>
        </Box>
      </AppShell.Header>

      <AppShell.Navbar className={classes.navbar} px={12} pt={0} pb="md">
        <Box
          visibleFrom="md"
          h={56}
          px={10}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            overflow: "hidden",
            flexShrink: 0,
          }}
        >
          <Group gap={9} wrap="nowrap" style={{ flexShrink: 0 }}>
            <Tooltip label="Expand sidebar" position="right" disabled={!railCollapsed} withArrow>
              <UnstyledButton
                className={classes.brandSlot}
                data-collapsed={railCollapsed || undefined}
                onClick={() => {
                  if (railCollapsed) toggleRail();
                  else router.push(variant === "admin" ? "/admin" : "/dashboard");
                }}
                aria-label={railCollapsed ? "Expand sidebar" : "EduNexa home"}
              >
                <span className={classes.collapsedBrandLogo}>
                  <Logo href={null} size="sidebar" compact />
                </span>
                {railCollapsed && (
                  <span className={classes.collapsedBrandExpand}>
                    <IconLayoutSidebarLeftExpand size={20} stroke={1.75} />
                  </span>
                )}
              </UnstyledButton>
            </Tooltip>

            <Link
              href={variant === "admin" ? "/admin" : "/dashboard"}
              className={classes.brandWordmark}
              data-collapsed={railCollapsed || undefined}
            >
              EduNexa
            </Link>
          </Group>

          <Tooltip label="Collapse sidebar" position="right" disabled={railCollapsed} withArrow>
            <UnstyledButton
              className={classes.collapseBtn}
              data-collapsed={railCollapsed || undefined}
              onClick={toggleRail}
              aria-label="Collapse sidebar"
            >
              <IconLayoutSidebarLeftCollapse size={17} stroke={1.75} />
            </UnstyledButton>
          </Tooltip>
        </Box>
        <AppShell.Section grow component={ScrollArea} scrollbarSize={6} mt={4}>
          <NavSections
            sections={sections}
            pathname={pathname}
            collapsed={railCollapsed}
            onNavigate={close}
          />
        </AppShell.Section>
        {variant === "admin" && !railCollapsed && (
          <AppShell.Section pt="md">
            <AdminBox />
          </AppShell.Section>
        )}
      </AppShell.Navbar>

      <AppShell.Main className={classes.main}>
        <Box px={{ base: "sm", sm: "md", md: 24 }} pb={{ base: "lg", md: 24 }} pt={{ base: "xs", md: 4 }}>
          <Box
            className={classes.canvas}
            p={{ base: "md", sm: "xl", md: 36 }}
            maw={1280}
            mx="auto"
          >
            {children}
          </Box>
        </Box>
      </AppShell.Main>

      {variant === "student" && (
        <AppShell.Footer className={classes.footer} hiddenFrom="md">
          <MobileTabBar pathname={pathname} />
        </AppShell.Footer>
      )}

      <Modal
        opened={searchOpened}
        onClose={searchHandlers.close}
        withCloseButton={false}
        size="md"
        padding="md"
      >
        <GlobalSearch variant={variant} onNavigate={searchHandlers.close} autoFocus />
      </Modal>
    </AppShell>
  );
}

/* ---------------- pieces ---------------- */

function NavSections({
  sections,
  pathname,
  collapsed,
  onNavigate,
}: {
  sections: NavSection[];
  pathname: string;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  return (
    <nav aria-label="Main">
      {sections.map((section, idx) => (
        <Box key={section.label} mt={idx === 0 ? 0 : 16}>
          <Box className={classes.sectionHeader} data-collapsed={collapsed || undefined}>
            <Text fz={10.5} fw={600} lts="0.06em" tt="uppercase" px={12} className={classes.sectionHeaderText}>
              {section.label}
            </Text>
          </Box>
          <Stack gap={2}>
            {section.items.map((item) => (
              <NavLinkItem
                key={item.href}
                item={item}
                active={isActive(pathname, item)}
                collapsed={collapsed}
                onClick={onNavigate}
              />
            ))}
          </Stack>
        </Box>
      ))}
    </nav>
  );
}

function NavLinkItem({
  item,
  active,
  collapsed,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      className={classes.link}
      data-active={active || undefined}
      data-collapsed={collapsed || undefined}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      onClick={onClick}
    >
      <Icon size={18} stroke={1.75} style={{ flexShrink: 0 }} />
      <span className={classes.linkLabel} data-collapsed={collapsed || undefined}>
        {item.label}
      </span>
    </Link>
  );

  if (!collapsed) return link;
  return (
    <Tooltip label={item.label} position="right" withArrow>
      {link}
    </Tooltip>
  );
}

function AdminBox() {
  return (
    <div className={classes.usageBox}>
      <Group gap="sm" wrap="nowrap">
        <ThemeIcon variant="light" radius="md" size={34}>
          <IconShieldLock size={18} />
        </ThemeIcon>
        <div>
          <Text fw={700} fz="sm">
            Admin
          </Text>
          <Text fz="xs" c="dimmed">
            Signed in as admin
          </Text>
        </div>
      </Group>
    </div>
  );
}

function GlobalSearch({
  variant,
  onNavigate,
  autoFocus,
}: {
  variant: Variant;
  onNavigate?: () => void;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const documents = useWorkspace((s) => s.documents);
  const flashcardSets = useWorkspace((s) => s.flashcardSets);
  const notes = useWorkspace((s) => s.notes);
  const quizzes = useWorkspace((s) => s.quizzes);
  const pdfChats = useWorkspace((s) => s.pdfChats);
  const youtubeChats = useWorkspace((s) => s.youtubeChats);

  const baseItems = searchIndex.filter((i) => i.scope === variant);
  const dynamicItems =
    variant === "student"
      ? [
          ...documents.map((d) => ({
            label: `Document: ${d.name}`,
            href: d.type === "youtube" ? "/documents" : `/documents/${d.id}`,
          })),
          ...flashcardSets.map((s) => ({
            label: `Flashcards: ${s.title}`,
            href: `/flashcards/${s.id}/study`,
          })),
          ...notes.map((n) => ({
            label: `Note: ${n.title}`,
            href: `/notes?highlight=${encodeURIComponent(n.title)}`,
          })),
          ...quizzes.map((q) => ({
            label: `Quiz: ${q.title}`,
            href: `/quizzes?highlight=${encodeURIComponent(q.title)}`,
          })),
          ...pdfChats.map((c) => ({
            label: `PDF Chat: ${c.title}`,
            href: `/chat-pdf?highlight=${encodeURIComponent(c.title)}`,
          })),
          ...youtubeChats.map((c) => ({
            label: `YouTube Chat: ${c.title}`,
            href: `/chat-youtube?highlight=${encodeURIComponent(c.title)}`,
          })),
        ]
      : [];

  const seen = new Set<string>();
  const items = [...dynamicItems, ...baseItems].filter((entry) => {
    if (seen.has(entry.label)) return false;
    seen.add(entry.label);
    return true;
  });

  return (
    <Box className={classes.search}>
      <Autocomplete
        aria-label="Search"
        autoFocus={autoFocus}
        size="sm"
        placeholder={variant === "admin" ? "Search admin console…" : "Search documents, flashcards, notes, quizzes…"}
        leftSection={<IconSearch size={15} />}
        data={items.map((i) => i.label)}
        limit={10}
        classNames={{ input: classes.searchInput }}
        onOptionSubmit={(value) => {
          const hit = items.find((i) => i.label === value);
          if (hit) {
            router.push(hit.href);
            onNavigate?.();
          }
        }}
        comboboxProps={{ shadow: "md" }}
      />
    </Box>
  );
}

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  when: string;
  read: boolean;
}

const NOTIF_STORAGE_KEY = "edunexa:notifications:v1";

function loadNotifications(): NotificationItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(NOTIF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as NotificationItem[];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function NotificationsBell() {
  const [items, setItems] = useState<NotificationItem[]>(loadNotifications);

  const persist = (next: NotificationItem[]) => {
    setItems(next);
    try {
      window.localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const unreadCount = items.filter((n) => !n.read).length;

  const markRead = (id: string) => {
    persist(items.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const removeOne = (id: string) => {
    persist(items.filter((n) => n.id !== id));
  };

  const markAllRead = () => {
    persist(items.map((n) => ({ ...n, read: true })));
  };

  const deleteAll = () => {
    persist([]);
  };

  return (
    <Popover width={340} position="bottom-end" shadow="md" radius="lg" zIndex={300} withArrow>
      <Popover.Target>
        <Indicator
          color="red"
          size={8}
          offset={6}
          withBorder
          processing={false}
          disabled={unreadCount === 0}
        >
          <ActionIcon
            variant="default"
            size={34}
            radius="md"
            className={classes.headerControl}
            aria-label="Notifications"
          >
            <IconBell size={16} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p={0} className={classes.notifDropdown}>
        <Group justify="space-between" align="center" px="md" py={12}>
          <Group gap={8} align="center">
            <Text fw={600} fz={14}>
              Notifications
            </Text>
            {unreadCount > 0 && (
              <Badge size="xs" variant="light" color="brand" radius="sm">
                {unreadCount} new
              </Badge>
            )}
          </Group>
          {items.length > 0 && (
            <Group gap={4} wrap="nowrap">
              <UnstyledButton
                className={classes.notifActionBtn}
                onClick={markAllRead}
                disabled={unreadCount === 0}
              >
                <IconChecks size={13} stroke={2} />
                <span>All read</span>
              </UnstyledButton>
              <UnstyledButton
                className={`${classes.notifActionBtn} ${classes.notifActionDanger}`}
                onClick={deleteAll}
              >
                <IconTrash size={13} stroke={1.9} />
                <span>Delete all</span>
              </UnstyledButton>
            </Group>
          )}
        </Group>

        <Divider />

        {items.length === 0 ? (
          <Stack align="center" gap={6} py={32} px="md">
            <IconBellOff size={22} stroke={1.6} color="#94A3B8" />
            <Text fz={13} fw={600}>
              No notifications
            </Text>
            <Text fz={12} c="dimmed" ta="center">
              You&apos;re all caught up.
            </Text>
          </Stack>
        ) : (
          <ScrollArea.Autosize mah={320}>
            <Stack gap={0}>
              {items.map((n) => (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  className={classes.notifRow}
                  data-unread={!n.read || undefined}
                  onClick={() => markRead(n.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      markRead(n.id);
                    }
                  }}
                >
                  <span className={classes.notifDot} data-unread={!n.read || undefined} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text fz={13} fw={n.read ? 500 : 600} lh={1.35}>
                      {n.title}
                    </Text>
                    <Text fz={12} c="dimmed" lh={1.4} mt={2}>
                      {n.body} · {n.when}
                    </Text>
                  </div>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="xs"
                    className={classes.notifDismissBtn}
                    aria-label={`Delete notification ${n.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeOne(n.id);
                    }}
                  >
                    <IconX size={13} />
                  </ActionIcon>
                </div>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}

function UserMenu({ variant }: { variant: Variant }) {
  const user = useSession((s) => s.user);
  const router = useRouter();
  if (!user) return null;

  return (
    <Menu position="bottom-end" width={220} shadow="md">
      <Menu.Target>
        <UnstyledButton className={classes.userButton} aria-label="Account menu" style={{ padding: 2, borderRadius: "999px" }}>
          <Avatar
            src={getAvatarUrl(user.email, user.avatarUrl)}
            color="brand"
            variant="filled"
            radius="xl"
            size={34}
          >
            {initials(user.name)}
          </Avatar>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{user.email}</Menu.Label>
        {variant === "student" && (
          <>
            <Menu.Item component={Link} href="/profile" leftSection={<IconUserCircle size={16} />}>
              Profile
            </Menu.Item>
            <Menu.Item component={Link} href="/settings" leftSection={<IconSettings size={16} />}>
              Settings
            </Menu.Item>
            <Menu.Item component={Link} href="/plans" leftSection={<IconCrown size={16} />}>
              Plans & Usage
            </Menu.Item>
            <Menu.Item
              component={Link}
              href="/payment-history"
              leftSection={<IconReceipt size={16} />}
            >
              Payment History
            </Menu.Item>
            <Menu.Divider />
          </>
        )}
        <Menu.Item
          color="red"
          leftSection={<IconLogout size={16} />}
          onClick={() => {
            clearWorkspaceState();
            signOut();
            router.push(variant === "admin" ? "/admin" : "/login");
          }}
        >
          Log out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function MobileTabBar({ pathname }: { pathname: string }) {
  return (
    <Group component="nav" aria-label="Primary" h="100%" gap={0} wrap="nowrap">
      {mobileTabs.map((tab) => {
        const Icon = tab.icon;
        const active = isActive(pathname, tab);
        return (
          <Link key={tab.href} href={tab.href} className={classes.tab} data-active={active || undefined}>
            <span className={classes.tabIcon}>
              <Icon size={20} stroke={1.8} />
            </span>
            {tab.label}
          </Link>
        );
      })}
    </Group>
  );
}
