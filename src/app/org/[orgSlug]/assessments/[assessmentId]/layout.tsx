import type { ReactNode } from "react";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import type { CopilotEntityRef } from "@/lib/schemas";
import { CopilotContextPill } from "@/shared-components/copilot-context-pill";
import { db } from "@/server/db/client";
import { requireWorkspace } from "@/server/organizations";
import { resolveCopilotFocus } from "@/server/services/copilot/resolve-copilot-focus";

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
// `events/` sub-route; an id the workspace does not own resolves to no pill.
/** Wrap the assessment pages with the pill that opens Copilot on this assessment. */
export default async function AssessmentLayout({
  children,
  params,
}: AssessmentLayoutProps) {
  const { orgSlug, assessmentId } = await params;
  const workspace = await requireWorkspace(orgSlug);
  const focus: CopilotEntityRef[] = [
    { kind: CopilotEntityKind.Assessment, id: assessmentId },
  ];
  const [subject] = await resolveCopilotFocus({
    organizationId: workspace.organizationId,
    refs: focus,
    database: db,
  });

  return (
    <>
      {children}
      {subject !== undefined && (
        <CopilotContextPill
          orgSlug={orgSlug}
          focus={focus}
          subjectLabel={subject.label}
        />
      )}
    </>
  );
}
