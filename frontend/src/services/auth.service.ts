import { apiRequest, hasAuthToken, setAuthToken } from "@/lib/api-client";
import { fail, ok } from "@/lib/mock-api";
import type {
  ApiResult,
  AuthCredentials,
  ChangePasswordPayload,
  PlanId,
  RegisterPayload,
  User,
} from "@/types";

interface BackendUser {
  user_id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  role: "student" | "admin";
  status: "active" | "suspended";
  weekly_goal?: number;
  created_at?: string;
  plan?: { name?: string };
}

interface AuthResponse {
  token: string;
  token_type: string;
  expires_in: number;
  user: BackendUser;
}

export function mapBackendUser(u: BackendUser, fallbackPlan: PlanId = "free"): User {
  const planName = (u.plan?.name || "").toLowerCase();
  const plan: PlanId = planName === "pro" || planName === "tester" ? "pro" : fallbackPlan;
  return {
    id: u.user_id,
    name: u.full_name,
    email: u.email,
    role: u.role,
    plan,
    status: u.status,
    joinedAt: u.created_at ? u.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
    avatarUrl: u.avatar_url || undefined,
  };
}

export async function login(credentials: AuthCredentials): Promise<ApiResult<User>> {
  const res = await apiRequest<AuthResponse>("POST", "/api/auth/login", {
    skipAuth: true,
    body: {
      email: credentials.email.trim(),
      password: credentials.password,
    },
  });

  if (res.ok) {
    setAuthToken(res.data.token, credentials.remember ?? true);
    if (res.data.user.role === "student") {
      const profileRes = await apiRequest<BackendUser>("GET", "/api/profile");
      if (profileRes.ok) {
        return ok(mapBackendUser(profileRes.data));
      }
    }
    return ok(mapBackendUser(res.data.user, res.data.user.role === "admin" ? "pro" : "free"));
  }

  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }

  return res;
}

export async function loginWithGoogle(): Promise<ApiResult<User>> {
  const res = await apiRequest<AuthResponse>("GET", "/api/auth/google", { skipAuth: true });
  if (res.ok) {
    setAuthToken(res.data.token);
    return ok(mapBackendUser(res.data.user));
  }
  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }
  return res;
}

export async function register(payload: RegisterPayload): Promise<ApiResult<User>> {
  const res = await apiRequest<AuthResponse>("POST", "/api/auth/register", {
    skipAuth: true,
    body: {
      name: payload.name.trim(),
      email: payload.email.trim(),
      password: payload.password,
    },
  });

  if (res.ok) {
    setAuthToken(res.data.token);
    return ok(mapBackendUser(res.data.user, "free"));
  }

  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }

  return res;
}

export async function logoutFromBackend(): Promise<void> {
  if (hasAuthToken()) {
    await apiRequest("POST", "/api/auth/logout");
  }
  setAuthToken(null);
}

export async function requestPasswordReset(email: string): Promise<ApiResult<{ email: string }>> {
  const res = await apiRequest<{ message: string }>("POST", "/api/auth/forgot-password", {
    skipAuth: true,
    body: { email: email.trim() },
  });
  if (res.ok) {
    return ok({ email });
  }
  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }
  return res;
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<ApiResult<{ message: string }>> {
  const res = await apiRequest<{ message: string }>("POST", "/api/auth/reset-password", {
    skipAuth: true,
    body: { token: token.trim(), new_password: newPassword },
  });
  if (res.ok) {
    return ok({ message: res.data.message || "Password updated." });
  }
  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }
  return res;
}

export async function changePassword(
  _email: string,
  payload: ChangePasswordPayload,
): Promise<ApiResult<{ message: string }>> {
  const res = await apiRequest<AuthResponse & { message: string }>(
    "POST",
    "/api/auth/change-password",
    {
      body: {
        current_password: payload.currentPassword,
        new_password: payload.newPassword,
      },
    },
  );
  if (res.ok) {
    if (res.data.token) {
      setAuthToken(res.data.token);
    }
    return ok({ message: res.data.message || "Your password has been updated." });
  }
  if (res.error.status === 0) {
    return fail(503, "SERVICE_UNAVAILABLE", "Authentication server is currently unreachable.");
  }
  return res;
}
