import type { Metadata } from "next";
import { ProfileView } from "@/components/features/profile/ProfileView";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return <ProfileView />;
}
