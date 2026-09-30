import type { Metadata } from "next";
import { AgenticProfilePanel } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-profile-panel";
import { AGENTIC_PROFILE_TAB_SEARCH_PARAM } from "@/lib/constants/agentic-profile";
import { toAgenticProfileTab } from "@/lib/helpers/agentic-profile/to-agentic-profile-tab";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticProfilePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Agentic profile · Kismet" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Agentic profile tab; the dashboard layout gates access. */
export default async function AgenticProfilePage({
  searchParams,
}: AgenticProfilePageProps) {
  const params = await searchParams;
  return (
    <AgenticProfilePanel
      initialTab={toAgenticProfileTab(params[AGENTIC_PROFILE_TAB_SEARCH_PARAM])}
    />
  );
}
