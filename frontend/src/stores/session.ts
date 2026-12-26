"use client";

import { AUTH_EXPIRED_EVENT, apiRequest, hasAuthToken, setAuthToken } from "@/lib/api-client";
import { createPersistedStore } from "@/lib/persisted-store";
import { getPlan } from "@/mock/accounts";
import { logoutFromBackend, mapBackendUser } from "@/services/auth.service";
import type { DailyUsage, PlanId, UsageFeature, User } from "@/types";

export interface SessionState {
  hydrated: boolean;
  user: User | null;
  usage: DailyUsage;
  weeklyGoal: number;
  limitModalOpen: boolean;
}

const initialUsage: DailyUsage = {
  used: 0,
  limit: 10,
  byFeature: { flashcards: 0, chat: 0, quizNotes: 0, youtube: 0 },
};

const initialState: SessionState = {
  hydrated: false,
  user: null,
  usage: initialUsage,
  weeklyGoal: 10,
  limitModalOpen: false,
};

export const sessionStore = createPersistedStore<SessionState>("edunexa-session", initialState, {
  hydratedKey: "hydrated",
});

export const useSession = sessionStore.useStore;

if (typeof window !== "undefined") {
  window.addEventListener(AUTH_EXPIRED_EVENT, () => {
    try {
      window.localStorage.removeItem("edunexa-workspace-v1");
    } catch {
      // ignore storage errors
    }
    sessionStore.set((s) => ({
      ...s,
      user: null,
      usage: initialUsage,
      limitModalOpen: false,
    }));
  });
}

/* ---------- backend sync ---------- */

interface BackendProfileResponse {
  user_id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  role: "student" | "admin";
  status: "active" | "suspended";
  weekly_goal?: number;
  created_at?: string;
  plan?: { name?: string; daily_ai_limit?: number; max_file_mb?: number };
  usage?: { used?: number; remaining?: number };
}

interface BackendUsageResponse {
  plan: string;
  daily_limit: number;
  used: number;
  remaining: number;
  by_feature: { feature: string; used: number }[];
}

export async function refreshUsageFromBackend(): Promise<void> {
  if (!hasAuthToken()) return;
  const res = await apiRequest<BackendUsageResponse>("GET", "/api/usage");
  if (!res.ok) return;

  const byFeature: Record<UsageFeature, number> = {
    flashcards: 0,
    chat: 0,
    quizNotes: 0,
    youtube: 0,
  };
  for (const row of res.data.by_feature || []) {
    if (row.feature === "flashcard") byFeature.flashcards += row.used;
    else if (row.feature === "chat_pdf") byFeature.chat += row.used;
    else if (row.feature === "quiz" || row.feature === "notes") byFeature.quizNotes += row.used;
    else if (row.feature === "chat_youtube") byFeature.youtube += row.used;
  }

  sessionStore.set((s) => ({
    ...s,
    usage: {
      used: res.data.used,
      limit: res.data.daily_limit,
      byFeature,
    },
  }));
}

export async function syncSessionFromBackend(): Promise<boolean> {
  if (!hasAuthToken()) return false;
  const res = await apiRequest<BackendProfileResponse>("GET", "/api/profile");
  if (!res.ok) return false;

  const mapped = mapBackendUser(res.data);
  sessionStore.set((s) => ({
    ...s,
    user: mapped,
    weeklyGoal: res.data.weekly_goal ?? s.weeklyGoal,
    usage: {
      ...s.usage,
      limit: res.data.plan?.daily_ai_limit ?? getPlan(mapped.plan).dailyLimit,
      used: res.data.usage?.used ?? s.usage.used,
    },
  }));
  await refreshUsageFromBackend();
  return true;
}

/* ---------- actions ---------- */

const emptyUsage: DailyUsage = {
  used: 0,
  limit: 20,
  byFeature: { flashcards: 0, chat: 0, quizNotes: 0, youtube: 0 },
};

function clearPersistedWorkspaceCache() {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("edunexa-workspace-v1");
    } catch {
      // ignore storage errors
    }
  }
}

export function signIn(user: User) {
  const prevUserId = sessionStore.get().user?.id;
  if (prevUserId !== user.id) {
    clearPersistedWorkspaceCache();
  }
  sessionStore.set((s) => ({
    ...s,
    user,
    usage:
      prevUserId !== user.id
        ? { ...emptyUsage, limit: getPlan(user.plan).dailyLimit }
        : { ...s.usage, limit: getPlan(user.plan).dailyLimit },
  }));
}

export function signOut() {
  void logoutFromBackend();
  clearPersistedWorkspaceCache();
  sessionStore.set((s) => ({ ...s, user: null, usage: emptyUsage, limitModalOpen: false }));
}

export async function updateProfile(
  patch: Partial<Pick<User, "name" | "email" | "avatarUrl">>,
): Promise<{ ok: boolean; error?: string }> {
  const prevUser = sessionStore.get().user;
  sessionStore.set((s) => (s.user ? { ...s, user: { ...s.user, ...patch } } : s));
  if (hasAuthToken()) {
    const body: Record<string, string> = {};
    if (patch.name) body.full_name = patch.name;
    if (
      patch.avatarUrl &&
      (/^\/avatars\/avatar-(?:[1-9]|10)\.png$/i.test(patch.avatarUrl) ||
        /^https?:\/\/.+/i.test(patch.avatarUrl))
    ) {
      body.avatar_url = patch.avatarUrl;
    }
    if (Object.keys(body).length > 0) {
      const res = await apiRequest("PUT", "/api/profile", { body });
      if (!res.ok) {
        sessionStore.set((s) => ({ ...s, user: prevUser }));
        return { ok: false, error: res.error.message };
      }
    }
  }
  return { ok: true };
}

export function setWeeklyGoal(goal: number) {
  sessionStore.set((s) => ({ ...s, weeklyGoal: goal }));
  if (hasAuthToken()) {
    void apiRequest("PUT", "/api/profile/goal", { body: { weekly_goal: goal } });
  }
}

export function syncThemeToBackend(theme: "light" | "dark") {
  if (hasAuthToken()) {
    void apiRequest("PUT", "/api/profile/theme", { body: { theme } });
  }
}

export async function deleteAccountFromBackend(): Promise<{ ok: boolean; error?: string }> {
  if (hasAuthToken()) {
    const res = await apiRequest("DELETE", "/api/profile", { body: { confirmation: "DELETE" } });
    if (!res.ok) {
      return { ok: false, error: res.error.message };
    }
    setAuthToken(null);
  }
  clearPersistedWorkspaceCache();
  sessionStore.set((s) => ({ ...s, user: null, usage: emptyUsage, limitModalOpen: false }));
  return { ok: true };
}

export function setPlan(plan: PlanId) {
  sessionStore.set((s) =>
    s.user
      ? {
          ...s,
          user: { ...s.user, plan },
          usage: { ...s.usage, limit: getPlan(plan).dailyLimit },
        }
      : s,
  );
}

export function consumeAiRequest(feature: UsageFeature): boolean {
  const { usage } = sessionStore.get();
  if (usage.used >= usage.limit) {
    sessionStore.set((s) => ({ ...s, limitModalOpen: true }));
    return false;
  }
  sessionStore.set((s) => ({
    ...s,
    usage: {
      ...s.usage,
      used: s.usage.used + 1,
      byFeature: { ...s.usage.byFeature, [feature]: s.usage.byFeature[feature] + 1 },
    },
  }));
  return true;
}

export function closeLimitModal() {
  sessionStore.set((s) => ({ ...s, limitModalOpen: false }));
}

export function openLimitModal() {
  sessionStore.set((s) => ({ ...s, limitModalOpen: true }));
}

export function resetUsage() {
  sessionStore.set((s) => ({ ...s, usage: { ...initialUsage, limit: s.usage.limit } }));
}

export function maxOutUsage() {
  sessionStore.set((s) => ({ ...s, usage: { ...s.usage, used: s.usage.limit } }));
}
