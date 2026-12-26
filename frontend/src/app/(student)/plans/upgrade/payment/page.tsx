import type { Metadata } from "next";
import { CheckoutPlanView } from "@/components/features/plans/CheckoutPlanView";

export const metadata: Metadata = { title: "Payment · Upgrade to Pro" };

export default function UpgradePaymentPage() {
  return <CheckoutPlanView />;
}
