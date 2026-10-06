import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { WorkingWithAiCoverageNote } from "@/shared-components/working-with-ai-coverage-note";
import { WorkingWithAiMetricsPanel } from "@/shared-components/working-with-ai-metrics-panel";
import { WorkingWithAiPromptTimeline } from "@/shared-components/working-with-ai-prompt-timeline";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateWorkingWithAiSectionProps = {
  dashboard: AssessmentDashboard | null;
};

type WaitingCardProps = {
  note: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function WaitingCard({ note }: WaitingCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">How you worked</h2>
        <p className="text-muted-foreground text-sm text-pretty">{note}</p>
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The candidate sees the same panel as the workspace, but only once the work is
// out of their hands: before submission the resolver returns PendingSubmission,
// so live counts can never be gamed against a target they can watch.
/** The candidate's mirror of how they worked, shown once the work is submitted. */
export function CandidateWorkingWithAiSection({
  dashboard,
}: CandidateWorkingWithAiSectionProps) {
  if (
    dashboard === null ||
    dashboard.disclosureVersion === AssessmentDisclosureVersion.V1
  ) {
    return null;
  }

  const { workingWithAi } = dashboard;
  switch (workingWithAi.kind) {
    case WorkingWithAiKind.NoCapture:
      return null;
    case WorkingWithAiKind.PendingSubmission:
    case WorkingWithAiKind.InProgress:
      return (
        <WaitingCard note="How you worked will be shown here after you submit." />
      );
    case WorkingWithAiKind.Processing:
      return (
        <WaitingCard note="Being summarised; check back in a few minutes." />
      );
    case WorkingWithAiKind.Available:
      return (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="text-sm font-medium">How you worked</h2>
            <WorkingWithAiMetricsPanel metrics={workingWithAi.metrics} />
            <WorkingWithAiCoverageNote coverage={workingWithAi.coverage} />
            <WorkingWithAiPromptTimeline prompts={workingWithAi.prompts} />
          </CardContent>
        </Card>
      );
  }
}
