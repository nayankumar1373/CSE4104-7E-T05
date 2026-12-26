import type { ApiError, ApiResult } from "@/types";

/** Simulated network latency for the mock API layer. */
export function delay(ms = 450): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(status: number, code: string, message: string): ApiResult<T> {
  const error: ApiError = { status, code, message };
  return { ok: false, error };
}

let counter = 0;
/** Deterministic-enough unique id for client-side mock records. */
export function uid(prefix = "id"): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}
