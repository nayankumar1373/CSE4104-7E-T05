"use client";

import type { ApiError, ApiResult } from "@/types";

const TOKEN_STORAGE_KEY = "edunexa-auth-token";
export const AUTH_EXPIRED_EVENT = "edunexa:auth-expired";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      window.localStorage.getItem(TOKEN_STORAGE_KEY) ||
      window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null, remember = true) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      if (remember) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasAuthToken(): boolean {
  return Boolean(getAuthToken());
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  skipAuth?: boolean;
  onRateLimited?: () => void;
}

export async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T>> {
  const { body, query, skipAuth = false, onRateLimited } = options;

  let url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `${url.includes("?") ? "&" : "?"}${qs}`;
  }

  const headers: Record<string, string> = {};
  if (!skipAuth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error: ApiError = {
      status: 0,
      code: "NETWORK_ERROR",
      message: "Could not reach the EduNexa backend server.",
    };
    return { ok: false, error };
  }

  if (res.status === 204) {
    return { ok: true, data: undefined as T };
  }

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === "object" && "error" in parsed
        ? (parsed as {
            error?: {
              code?: string;
              message?: string;
              details?: { field?: string; message?: string }[];
            };
          }).error
        : undefined;
    const code = errObj?.code || `HTTP_${res.status}`;
    const detailMsg =
      Array.isArray(errObj?.details) && errObj.details[0]?.message
        ? errObj.details[0].message
        : undefined;
    const message = detailMsg || errObj?.message || `Request failed with status ${res.status}`;
    if (res.status === 429 && code === "DAILY_LIMIT_REACHED") {
      onRateLimited?.();
    }
    if ((res.status === 401 || (res.status === 403 && code === "ACCOUNT_SUSPENDED")) && !skipAuth) {
      setAuthToken(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { status: res.status, code, message } }),
        );
      }
    }
    return {
      ok: false,
      error: { status: res.status, code, message },
    };
  }

  return { ok: true, data: parsed as T };
}
