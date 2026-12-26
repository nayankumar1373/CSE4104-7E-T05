import type { Metadata } from "next";
import { PaymentInstructionsView } from "@/components/features/plans/PaymentInstructionsView";

export const metadata: Metadata = { title: "Payment Instructions · Upgrade to Pro" };

export default async function PaymentGatewayPage({
  params,
}: {
  params: Promise<{ gateway: string }>;
}) {
  const { gateway } = await params;
  return <PaymentInstructionsView gateway={gateway} />;
}
