import {
  AssessmentDisclosureVersion,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { WorkbenchCoverageNote } from "@/shared-components/workbench-coverage-note";
import { WorkbenchMetricsPanel } from "@/shared-components/workbench-metrics-panel";
import { WorkbenchPromptTimeline } from "@/shared-components/workbench-prompt-timeline";
import { WorkbenchTerminalCommandLog } from "@/shared-components/workbench-terminal-command-log";
import { WorkbenchTranscriptViewer } from "@/shared-components/workbench-transcript-viewer";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateWorkbenchSectionProps = {
  assessmentId: string;
  dashboard: AssessmentDashboard | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The candidate sees the same panel as the workspace, but only once the work is
// out of their hands: before submission the resolver returns PendingSubmission,
// so live dwell timers can never be gamed against a target they can watch.
/** The candidate's mirror of how they worked, shown once the work is submitted. */
export function CandidateWorkbenchSection({
  assessmentId,
  dashboard,
}: CandidateWorkbenchSectionProps) {
  if (
    dashboard === null ||
    dashboard.disclosureVersion === AssessmentDisclosureVersion.V1
  ) {
    return null;
  }

  switch (dashboard.workbench.kind) {
    case WorkbenchDisclosureKind.NoActivity:
      return null;
    case WorkbenchDisclosureKind.PendingSubmission:
      return (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">How you worked</h2>
            <p className="text-muted-foreground text-sm text-pretty">
              Your workbench activity will be shown here after you submit.
            </p>
          </CardContent>
        </Card>
      );
    case WorkbenchDisclosureKind.Available:
      return (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">How you worked</h2>
            <WorkbenchMetricsPanel metrics={dashboard.workbench.metrics} />
            <WorkbenchCoverageNote coverage={dashboard.workbench.coverage} />
            <WorkbenchPromptTimeline prompts={dashboard.workbench.prompts} />
            <WorkbenchTranscriptViewer
              audience={DashboardAudience.Candidate}
              sessions={dashboard.workbench.sessions}
            />
            <WorkbenchTerminalCommandLog
              audience={DashboardAudience.Candidate}
              assessmentId={assessmentId}
            />
          </CardContent>
        </Card>
      );
  }
}
