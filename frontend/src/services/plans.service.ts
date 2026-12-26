"use client";

import { DEFAULT_PAYMENT_NUMBERS } from "@/config/payments";
import { apiRequest } from "@/lib/api-client";
import type {
  ApiResult,
  MobileBankingPlatform,
  Payment,
  PaymentGateway,
  PaymentNumbers,
  Plan,
} from "@/types";

interface BackendPlan {
  plan_id: number;
  name: string;
  daily_ai_limit: number;
  max_file_mb: number;
  price_bdt: number;
}

interface BackendPaymentMethod {
  method_key: "bKash" | "Nagad" | "Rocket" | "Upay";
  account_number: string;
  account_type: string;
}

interface BackendStudentPayment {
  payment_id: string;
  transaction_ref: string;
  sender_number?: string | null;
  amount: number;
  currency: string;
  gateway: string;
  status: "pending" | "success" | "failed";
  paid_at?: string | null;
  created_at: string;
  plan: string;
  subscription_status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
}

function mapGateway(raw: string): PaymentGateway {
  const lower = (raw || "").toLowerCase();
  if (lower === "bkash") return "bkash";
  if (lower === "nagad") return "nagad";
  if (lower === "upay") return "upay";
  if (lower === "rocket") return "rocket";
  return "sslcommerz";
}

function toBackendGateway(platform: MobileBankingPlatform): "bKash" | "Nagad" | "Rocket" | "Upay" {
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

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function buildPlanFeatures(p: BackendPlan): string[] {
  const isPro = p.name.toLowerCase() === "pro";
  if (isPro) {
    return [
      `${p.daily_ai_limit} AI requests per day`,
      `PDF, DOCX, PPTX uploads up to ${p.max_file_mb} MB`,
      "Flashcards, Quizzes, Magic Notes & PDF/YouTube Chat",
      "Priority AI processing",
    ];
  }
  return [
    `${p.daily_ai_limit} AI requests per day`,
    `PDF, DOCX, PPTX uploads up to ${p.max_file_mb} MB`,
    "Flashcards, Quizzes, Magic Notes & PDF/YouTube Chat",
    "Progress & study streak tracking",
  ];
}

export async function fetchPublicPlansApi(): Promise<ApiResult<Plan[]>> {
  const res = await apiRequest<{ data: BackendPlan[] }>("GET", "/api/plans", { skipAuth: true });
  if (!res.ok) return res;

  const mapped: Plan[] = res.data.data
    .filter((p) => ["free", "pro"].includes(p.name.toLowerCase()))
    .map((p) => ({
      id: p.name.toLowerCase() === "pro" ? "pro" : "free",
      name: p.name,
      priceBdt: Number(p.price_bdt) || 0,
      dailyLimit: Number(p.daily_ai_limit) || 0,
      maxFileMb: Number(p.max_file_mb) || 10,
      features: buildPlanFeatures(p),
    }));

  return { ok: true, data: mapped };
}

export async function fetchPaymentMethodsApi(): Promise<ApiResult<PaymentNumbers>> {
  const res = await apiRequest<{ data: BackendPaymentMethod[] }>("GET", "/api/payment-methods", {
    skipAuth: true,
  });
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

export async function submitManualPaymentApi(payload: {
  gateway: MobileBankingPlatform;
  senderNumber: string;
  transactionRef: string;
}): Promise<ApiResult<Payment>> {
  const res = await apiRequest<BackendStudentPayment>("POST", "/api/payments/manual", {
    body: {
      gateway: toBackendGateway(payload.gateway),
      sender_number: payload.senderNumber.trim(),
      transaction_ref: payload.transactionRef.trim(),
    },
  });
  if (!res.ok) return res;
  const p = res.data;
  return {
    ok: true,
    data: {
      id: p.payment_id,
      date: formatShortDate(p.created_at),
      userName: "",
      plan: p.plan.toLowerCase() === "pro" ? "pro" : "free",
      gateway: mapGateway(p.gateway),
      transactionId: p.transaction_ref,
      senderNumber: p.sender_number || undefined,
      amountBdt: Number(p.amount) || 0,
      status: p.status === "success" ? "paid" : p.status,
      submittedAt: new Date(p.created_at).getTime(),
      subscriptionStatus: "pending",
    },
  };
}

export async function fetchStudentPaymentsApi(): Promise<ApiResult<Payment[]>> {
  const res = await apiRequest<{ data: BackendStudentPayment[] }>("GET", "/api/payments", {
    query: { limit: 100 },
  });
  if (!res.ok) return res;

  const data: Payment[] = res.data.data.map((p) => ({
    id: p.payment_id,
    date: formatShortDate(p.paid_at || p.created_at),
    userName: "",
    plan: p.plan.toLowerCase() === "pro" ? "pro" : "free",
    gateway: mapGateway(p.gateway),
    transactionId: p.transaction_ref,
    senderNumber: p.sender_number || undefined,
    amountBdt: Number(p.amount) || 0,
    status: p.status === "success" ? "paid" : p.status,
    submittedAt: new Date(p.created_at).getTime(),
    subscriptionStatus: p.subscription_status || undefined,
    endDate: p.end_date ?? null,
  }));

  return { ok: true, data };
}
