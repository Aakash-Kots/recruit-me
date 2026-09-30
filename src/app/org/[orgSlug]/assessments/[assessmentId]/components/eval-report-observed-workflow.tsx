import type { ReactNode } from "react";
import { ObservedWorkflowDecisionList } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/observed-workflow-decision-list";
import { ObservedWorkflowOversightRow } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/observed-workflow-oversight-row";
import { ObservedWorkflowTimeline } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/observed-workflow-timeline";
import { EvalReportMomentJumpProvider } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-moment-jump-provider";
import type { ObservedWorkflowRunDetail } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportObservedWorkflowProps = {
  observedWorkflow: ObservedWorkflowRunDetail;
};

type ReportSectionProps = {
  id: string;
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ReportSection({ id, title, children }: ReportSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="flex scroll-mt-18 flex-col gap-3"
    >
      <h2 id={`${id}-heading`} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Jump buttons inside seek the evidence pane's player rather than opening the
// assessment page's Recording sheet.
/** The observed-workflow eval's own sections: oversight tiles, the session timeline and every agent decision. */
export function EvalReportObservedWorkflow({
  observedWorkflow,
}: EvalReportObservedWorkflowProps) {
  return (
    <EvalReportMomentJumpProvider>
      <ReportSection id="oversight" title="Oversight">
        <ObservedWorkflowOversightRow metrics={observedWorkflow.metrics} />
      </ReportSection>
      {observedWorkflow.timeline === null ||
      observedWorkflow.timeline.phases.length === 0 ? null : (
        <ReportSection id="timeline" title="Timeline">
          <ObservedWorkflowTimeline recording={observedWorkflow} />
        </ReportSection>
      )}
      <ReportSection id="agent-decisions" title="Agent decisions">
        <ObservedWorkflowDecisionList recording={observedWorkflow} />
      </ReportSection>
    </EvalReportMomentJumpProvider>
  );
}
