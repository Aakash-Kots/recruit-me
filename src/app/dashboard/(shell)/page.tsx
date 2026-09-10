import type { Metadata } from "next";
import { ProfileView } from "@/app/dashboard/components/profile-view";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Profile · recruit-me",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signed-in landing: the candidate's profile. The layout gates access. */
export default function DashboardPage() {
  return <ProfileView />;
}
