"use client";

import { DEFAULT_PAYMENT_NUMBERS } from "@/config/payments";
import { apiRequest } from "@/lib/api-client";
import type {
  AccountStatus,
  AdminKpis,
  AdminUserRow,
  ApiResult,
  MobileBankingPlatform,
  Payment,
  PaymentGateway,
  PaymentNumbers,
  PlanId,
  ReportType,
  SystemEvent,
} from "@/types";

interface PagedResponse<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function formatEventTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mapGateway(raw: string): PaymentGateway {
  const lower = (raw || "").toLowerCase();
  if (lower === "bkash") return "bkash";
  if (lower === "nagad") return "nagad";
  if (lower === "upay") return "upay";
  if (lower === "rocket") return "rocket";
  return "sslcommerz";
}

/* ---------------- Activity / Overview ---------------- */

interface BackendActivityResponse {
  users: {
    total_users: string | number;
    active_users: string | number;
    suspended_users: string | number;
    free?: string | number;
    pro?: string | number;
    tester?: string | number;
  };
  signups_per_day: { day: string; signups: string | number }[];
  ai_requests: {
    total: string | number;
    errors: string | number;
    tokens: string | number;
    avg_latency_ms: string | number;
    requests_today?: string | number;
    errors_24h?: string | number;
  };
  ai_by_feature?: { feature: string; requests: string | number }[];
  recent_events: { activity_type: string; created_at: string; email: string }[];
  recent_ai_errors: { feature: string; provider: string; model: string | null; created_at: string }[];
}

export interface AdminOverviewData {
  kpis: AdminKpis;
  activeUsers: number;
  suspendedUsers: number;
  signupsPerDay: { day: string; signups: number }[];
  usageByFeature: { feature: string; count: number }[];
  events: SystemEvent[];
}

const FEATURE_LABELS: Record<string, string> = {
  flashcard: "Flashcards",
  quiz: "Quizzes",
  notes: "Magic Notes",
  chat_pdf: "PDF Chat",
  chat_youtube: "YouTube Chat",
  youtube_summary: "YouTube Summary",
  knowledge_extract: "Doc Prep",
};

export async function fetchAdminOverviewApi(params?: {
  from?: string;
  to?: string;
}): Promise<ApiResult<AdminOverviewData>> {
  const actRes = await apiRequest<BackendActivityResponse>("GET", "/api/admin/activity", {
    query: params,
  });

  if (!actRes.ok) return actRes;

  const act = actRes.data;
  const totalUsers = Number(act.users.total_users) || 0;
  const activeUsers = Number(act.users.active_users) || 0;
  const suspendedUsers = Number(act.users.suspended_users) || 0;
  const proUsers = Number(act.users.pro) || 0;
  const testerUsers = Number(act.users.tester) || 0;
  const freeUsers =
    act.users.free !== undefined
      ? Number(act.users.free) || 0
      : Math.max(0, activeUsers - proUsers - testerUsers);

  const signupsPerDay = act.signups_per_day.map((r) => ({
    day: r.day.slice(5), // MM-DD
    signups: Number(r.signups) || 0,
  }));
  const newSignups = signupsPerDay.reduce((sum, r) => sum + r.signups, 0);

  const totalAiInRange = Number(act.ai_requests.total) || 0;
  const errorsInRange = Number(act.ai_requests.errors) || 0;
  const aiRequestsToday =
    act.ai_requests.requests_today !== undefined
      ? Number(act.ai_requests.requests_today) || 0
      : totalAiInRange;
  const errors24h =
    act.ai_requests.errors_24h !== undefined
      ? Number(act.ai_requests.errors_24h) || 0
      : errorsInRange;
  const errorRate = totalAiInRange > 0 ? Number(((errorsInRange / totalAiInRange) * 100).toFixed(1)) : 0;
  const avgPerActiveUser = activeUsers > 0 ? aiRequestsToday / activeUsers : 0;

  const featureTotals = new Map<string, number>();
  for (const row of act.ai_by_feature || []) {
    const label = FEATURE_LABELS[row.feature] || row.feature;
    featureTotals.set(label, (featureTotals.get(label) || 0) + (Number(row.requests) || 0));
  }
  const usageByFeature = [...featureTotals.entries()]
    .map(([feature, count]) => ({ feature, count }))
    .sort((a, b) => b.count - a.count);

  const events: SystemEvent[] = [
    ...act.recent_ai_errors.map((e, idx) => ({
      id: `err-${idx}-${e.created_at}`,
      time: formatEventTime(e.created_at),
      event: `AI ${e.feature} error (${e.model || e.provider})`,
      module: FEATURE_LABELS[e.feature] || e.feature,
      status: "error" as const,
    })),
    ...act.recent_events.slice(0, 12).map((e, idx) => ({
      id: `act-${idx}-${e.created_at}`,
      time: formatEventTime(e.created_at),
      event: `${e.activity_type.replace(/_/g, " ")} — ${e.email}`,
      module: "Workspace",
      status: "ok" as const,
    })),
  ].slice(0, 15);

  return {
    ok: true,
    data: {
      kpis: {
        totalUsers,
        proUsers,
        freeUsers,
        testerUsers,
        newSignups,
        signupsDelta: 0,
        aiRequestsToday,
        avgPerActiveUser,
        errors24h,
        errorRate,
      },
      activeUsers,
      suspendedUsers,
      signupsPerDay,
      usageByFeature,
      events,
    },
  };
}

/* ---------------- Users ---------------- */

interface BackendAdminUser {
  user_id: string;
  email: string;
  full_name: string;
  role: "student" | "admin";
  status: AccountStatus;
  created_at: string;
  last_login_at?: string | null;
  plan?: string | null;
  requests_7d?: number | string | null;
}

export async function fetchAdminUsersApi(params?: {
  q?: string;
  status?: AccountStatus;
  role?: "student" | "admin";
  plan?: "Free" | "Pro" | "Tester";
  page?: number;
  limit?: number;
}): Promise<ApiResult<{ data: AdminUserRow[]; total: number; totalPages: number }>> {
  const res = await apiRequest<PagedResponse<BackendAdminUser>>("GET", "/api/admin/users", {
    query: { role: "student", ...params },
  });
  if (!res.ok) return res;

  const data: AdminUserRow[] = res.data.data.map((u) => {
    const rawPlan = (u.plan || "Free").trim();
    const planName: AdminUserRow["planName"] =
      rawPlan === "Pro" || rawPlan === "Tester" || rawPlan === "Admin" ? rawPlan : "Free";
    return {
      id: u.user_id,
      name: u.full_name,
      email: u.email,
      role: u.role,
      plan: planName === "Pro" || planName === "Tester" ? ("pro" as PlanId) : ("free" as PlanId),
      planName,
      status: u.status,
      joinedAt: formatShortDate(u.created_at),
      requests7d: Number(u.requests_7d) || 0,
    };
  });

  return {
    ok: true,
    data: {
      data,
      total: Number(res.data.pagination.total) || data.length,
      totalPages: Math.max(1, Number(res.data.pagination.total_pages) || 1),
    },
  };
}

export async function updateAdminUserStatusApi(
  userId: string,
  status: AccountStatus,
): Promise<ApiResult<{ user_id: string; status: AccountStatus }>> {
  return apiRequest("PATCH", `/api/admin/users/${userId}/status`, { body: { status } });
}

export async function updateAdminUserPlanApi(
  userId: string,
  plan: "Free" | "Pro" | "Tester",
): Promise<ApiResult<{ user_id: string; plan: string }>> {
  return apiRequest("PATCH", `/api/admin/users/${userId}/plan`, { body: { plan } });
}

/* ---------------- Plans & Payments ---------------- */

export interface BackendAdminPlan {
  plan_id: number;
  name: string;
  daily_ai_limit: number;
  max_file_mb: number;
  price_bdt: number;
  is_active: boolean;
}

export async function fetchAdminPlansApi(): Promise<ApiResult<BackendAdminPlan[]>> {
  const res = await apiRequest<{ data: BackendAdminPlan[] }>("GET", "/api/admin/plans");
  if (!res.ok) return res;
  return { ok: true, data: res.data.data };
}

export async function updateAdminPlanApi(
  planId: number,
  patch: Partial<Pick<BackendAdminPlan, "daily_ai_limit" | "max_file_mb" | "price_bdt" | "is_active">>,
): Promise<ApiResult<BackendAdminPlan>> {
  return apiRequest("PUT", `/api/admin/plans/${planId}`, { body: patch });
}

interface BackendAdminPayment {
  payment_id: string;
  transaction_ref: string;
  sender_number?: string | null;
  email: string;
  full_name?: string | null;
  plan: string;
  amount: number;
  currency: string;
  gateway: string;
  status: "pending" | "success" | "failed";
  paid_at?: string | null;
  created_at: string;
}

export async function fetchAdminPaymentsApi(params?: {
  from?: string;
  to?: string;
  status?: "pending" | "success" | "failed";
  limit?: number;
}): Promise<ApiResult<Payment[]>> {
  const res = await apiRequest<PagedResponse<BackendAdminPayment>>("GET", "/api/admin/payments", {
    query: { limit: 100, ...params },
  });
  if (!res.ok) return res;
  return {
    ok: true,
    data: res.data.data.map((p) => ({
      id: p.payment_id,
      date: formatShortDate(p.paid_at || p.created_at),
      userName: p.full_name ? `${p.full_name} (${p.email})` : p.email,
      plan: p.plan.toLowerCase() === "pro" ? "pro" : "free",
      gateway: mapGateway(p.gateway),
      transactionId: p.transaction_ref,
      senderNumber: p.sender_number || undefined,
      amountBdt: Number(p.amount) || 0,
      status: p.status === "success" ? "paid" : p.status,
      submittedAt: new Date(p.created_at).getTime(),
    })),
  };
}

export async function reviewAdminPaymentApi(
  paymentId: string,
  action: "approve" | "reject",
): Promise<ApiResult<{ payment_id: string; transaction_ref: string; status: string }>> {
  return apiRequest("PATCH", `/api/admin/payments/${paymentId}`, { body: { action } });
}

interface BackendPaymentMethod {
  method_key: "bKash" | "Nagad" | "Rocket" | "Upay";
  account_number: string;
  account_type: string;
}

function toBackendMethodKey(platform: MobileBankingPlatform): "bKash" | "Nagad" | "Rocket" | "Upay" {
  switch (platform) {
    case "bkash":
      return "bKash";
    case "nagad":
      return "Nagad";
    case "rocket":
      return "Rocket";
    case "upay":
      return "Upay";
  }
}

export async function fetchAdminPaymentMethodsApi(): Promise<ApiResult<PaymentNumbers>> {
  const res = await apiRequest<{ data: BackendPaymentMethod[] }>("GET", "/api/admin/payment-methods");
  if (!res.ok) return res;
  const numbers: PaymentNumbers = { ...DEFAULT_PAYMENT_NUMBERS };
  for (const row of res.data.data) {
    const key = row.method_key.toLowerCase() as MobileBankingPlatform;
    if (key in numbers && row.account_number) {
      numbers[key] = row.account_number;
    }
  }
  return { ok: true, data: numbers };
}

export async function updateAdminPaymentMethodApi(
  platform: MobileBankingPlatform,
  accountNumber: string,
): Promise<ApiResult<BackendPaymentMethod>> {
  return apiRequest("PUT", `/api/admin/payment-methods/${toBackendMethodKey(platform)}`, {
    body: { account_number: accountNumber.trim() },
  });
}

/* ---------------- Reports ---------------- */

function toBackendReportType(type: ReportType): "usage" | "user-growth" | "payments" {
  return type === "growth" ? "user-growth" : type;
}

export async function fetchAdminReportJsonApi(params: {
  type: ReportType;
  from?: string;
  to?: string;
}): Promise<ApiResult<{ title: string; columns: string[]; rows: string[][] }>> {
  const backendType = toBackendReportType(params.type);
  const res = await apiRequest<{
    type: string;
    rows: Record<string, unknown>[];
  }>("GET", "/api/admin/reports", {
    query: { type: backendType, format: "json", from: params.from, to: params.to },
  });
  if (!res.ok) return res;

  const titleMap: Record<ReportType, string> = {
    usage: "AI usage report",
    growth: "User growth report",
    payments: "Payments report",
  };
  const rawRows = res.data.rows || [];
  if (!rawRows.length) {
    return {
      ok: true,
      data: {
        title: titleMap[params.type],
        columns:
          params.type === "usage"
            ? ["Day", "Feature", "Requests", "Users"]
            : params.type === "growth"
              ? ["Day", "New users", "Cumulative"]
              : ["Day", "Transaction", "Email", "Gateway", "Amount", "Status"],
        rows: [],
      },
    };
  }

  const keys = Object.keys(rawRows[0]);
  const columns = keys.map((k) =>
    k
      .replace(/_/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase()),
  );
  const rows = rawRows.map((r) => keys.map((k) => String(r[k] ?? "")));
  return { ok: true, data: { title: titleMap[params.type], columns, rows } };
}

export async function fetchAdminReportCsvApi(params: {
  type: ReportType;
  from?: string;
  to?: string;
}): Promise<ApiResult<string>> {
  const backendType = toBackendReportType(params.type);
  return apiRequest<string>("GET", "/api/admin/reports", {
    query: { type: backendType, format: "csv", from: params.from, to: params.to },
  });
}
