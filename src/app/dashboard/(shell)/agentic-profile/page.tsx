import type { Metadata } from "next";
import { AgenticProfilePanel } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-profile-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Agentic profile · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Agentic profile tab; the dashboard layout gates access. */
export default function AgenticProfilePage() {
  return <AgenticProfilePanel />;
}
