import type { ReactNode } from "react";
import { requireWorkspace } from "@/server/organizations";
import { AssessmentChatPill } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-pill";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string; assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Layout */
// /////////////////////////////////////////////

// The pill lives in the layout so it persists across the detail page and its
// `events/` sub-route, inside the org shell's content region, with no route change.
/** Wrap the assessment pages with the floating chat pill. */
export default async function AssessmentLayout({
  children,
  params,
}: AssessmentLayoutProps) {
  const { orgSlug, assessmentId } = await params;
  const workspace = await requireWorkspace(orgSlug);

  return (
    <>
      {children}
      <AssessmentChatPill
        organizationId={workspace.organizationId}
        assessmentId={assessmentId}
      />
    </>
  );
}
