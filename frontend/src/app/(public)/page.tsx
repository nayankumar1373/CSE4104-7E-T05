import type { Metadata } from "next";
import { LandingPage } from "@/components/features/landing/LandingPage";

export const metadata: Metadata = {
  title: "EduNexa",
};

export default function HomePage() {
  return <LandingPage />;
}
