import type { Metadata } from "next";
import { UpgradePlanView } from "@/components/features/plans/UpgradePlanView";

export const metadata: Metadata = { title: "Upgrade to Pro" };

export default function UpgradePlanPage() {
  return <UpgradePlanView />;
}
