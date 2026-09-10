import type { Metadata } from "next";
import { ResumePanel } from "@/app/dashboard/(shell)/resume/components/resume-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Resume · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Resume management tab; the dashboard layout gates access. */
export default function ResumePage() {
  return <ResumePanel />;
}
