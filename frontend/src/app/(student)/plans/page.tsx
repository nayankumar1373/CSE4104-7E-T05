import type { Metadata } from "next";
import { PlansView } from "@/components/features/plans/PlansView";

export const metadata: Metadata = { title: "Plans & Usage" };

export default function PlansPage() {
  return <PlansView />;
}
