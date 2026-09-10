import type { Metadata } from "next";
import { CandidateCallsPanel } from "@/app/dashboard/(shell)/calls/components/candidate-calls-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Calls · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The calls businesses have booked with you; the layout gates access. */
export default function CallsPage() {
  return <CandidateCallsPanel />;
}
