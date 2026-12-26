import type { Metadata } from "next";
import { PaymentHistoryView } from "@/components/features/plans/PaymentHistoryView";

export const metadata: Metadata = { title: "Payment History" };

export default function PaymentHistoryPage() {
  return <PaymentHistoryView />;
}
