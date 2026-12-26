import type { Metadata } from "next";
import { Suspense } from "react";
import { FullPageLoader } from "@/components/common/FullPageLoader";
import { LoginView } from "@/components/features/auth/LoginView";

export const metadata: Metadata = {
  title: "Log in",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<FullPageLoader label="Loading login…" />}>
      <LoginView />
    </Suspense>
  );
}
