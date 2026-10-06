import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import type { CaptureMetricValues } from "@/lib/types/capture-query";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateWorkingSummaryProps = {
  dashboardPromise: Promise<AssessmentDashboard>;
};

type BehaviorLineProps = {
  metrics: CaptureMetricValues;
};

type CountPartInput = {
  count: number | null | undefined;
  noun: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A metric the capture couldn't see is left out rather than read as zero.
function toCountPart({ count, noun }: CountPartInput): string | null {
  return count === null || count === undefined ? null : pluralize(count, noun);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BehaviorLine({ metrics }: BehaviorLineProps) {
  const reviewAfterTurnRate = metrics[CaptureMetricName.ReviewAfterTurnRate];
  const parts = [
    reviewAfterTurnRate === null || reviewAfterTurnRate === undefined
      ? null
      : `Reviews the diff after ${Math.round(reviewAfterTurnRate * 100)}% of turns`,
    toCountPart({
      count: metrics[CaptureMetricName.ManualLinesChanged],
      noun: "hand-edited line",
    }),
    toCountPart({
      count: metrics[CaptureMetricName.InterruptCount],
      noun: "interrupt",
    }),
    toCountPart({
      count: metrics[CaptureMetricName.FailedTurnCount],
      noun: "failed turn",
    }),
  ].filter((part): part is string => part !== null);

  return <p className="text-sm">{parts.join(" · ")}</p>;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Renders nothing until the session record shows the candidate prompted the
// agent, so an untouched assessment does not get a card of zeroes.
/** How the candidate worked with AI on the focused assessment: their review and hands-on habits. */
export async function CandidateWorkingSummary({
  dashboardPromise,
}: CandidateWorkingSummaryProps) {
  const dashboard = await dashboardPromise;
  if (dashboard.disclosureVersion === AssessmentDisclosureVersion.V1)
    return null;

  const { workingWithAi } = dashboard;
  if (workingWithAi.kind !== WorkingWithAiKind.Available) return null;
  const { metrics } = workingWithAi;
  if ((metrics[CaptureMetricName.PromptCount] ?? 0) === 0) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <h2 className="text-sm font-medium">How they worked</h2>
        <BehaviorLine metrics={metrics} />
        <p className="text-muted-foreground text-xs">
          Agent signals — advisory. Observed behavior, not a score; you decide.
        </p>
      </CardContent>
    </Card>
  );
}
