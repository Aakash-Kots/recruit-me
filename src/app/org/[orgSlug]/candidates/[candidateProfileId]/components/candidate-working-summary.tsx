import { CaretRight } from "@phosphor-icons/react/ssr";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { computePromptDimensionMeans } from "@/lib/helpers/workbench/compute-prompt-dimension-means";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import type {
  ReasoningGraphView,
  WorkbenchMetricsView,
} from "@/lib/types/workbench";
import { Card, CardContent } from "@/shadcn-components/card";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { PromptDimensionBars } from "@/shared-components/prompt-dimension-bars";
import { WorkbenchReasoningGraph } from "@/shared-components/workbench-reasoning-graph";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateWorkingSummaryProps = {
  dashboardPromise: Promise<AssessmentDashboard>;
};

type BehaviorLineProps = {
  metrics: WorkbenchMetricsView;
};

type ReasoningSummaryProps = {
  reasoning: ReasoningGraphView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BehaviorLine({ metrics }: BehaviorLineProps) {
  const parts = [
    metrics.reviewAfterTurnRate === null
      ? null
      : `Reviews the diff after ${Math.round(metrics.reviewAfterTurnRate * 100)}% of turns`,
    pluralize(metrics.manualLinesChanged, "hand-edited line"),
    pluralize(metrics.interruptCount, "interrupt"),
    pluralize(metrics.failedTurnCount, "failed turn"),
  ].filter((part): part is string => part !== null);

  return <p className="text-sm">{parts.join(" · ")}</p>;
}

// The narrative answers "how did they think" in a paragraph; the full graph is
// long, so it stays folded for whoever wants the evidence behind it.
function ReasoningSummary({ reasoning }: ReasoningSummaryProps) {
  return (
    <section aria-label="Reasoning" className="flex flex-col gap-3">
      <h3 className="text-muted-foreground text-xs">Reasoning</h3>
      <div className="text-sm">
        <MarkdownContent content={reasoning.narrative} />
      </div>
      {reasoning.openThreads.length === 0 ? null : (
        <ul className="flex flex-col gap-1.5">
          {reasoning.openThreads.map((thread) => (
            <li key={thread.title} className="text-sm">
              <span className="font-medium">{thread.title}</span>
              <span className="text-muted-foreground"> — {thread.summary}</span>
            </li>
          ))}
        </ul>
      )}
      <details className="group">
        <summary className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer list-none items-center gap-1.5 text-sm transition-colors">
          <CaretRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
          Reasoning graph
        </summary>
        <div className="pt-3">
          <WorkbenchReasoningGraph reasoning={reasoning} />
        </div>
      </details>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Renders nothing until the candidate has actually prompted or run the agent,
// so an untouched assessment does not get a card of zeroes.
/** How the candidate worked with AI on the focused assessment: prompt dimensions, habits and reasoning. */
export async function CandidateWorkingSummary({
  dashboardPromise,
}: CandidateWorkingSummaryProps) {
  const dashboard = await dashboardPromise;
  if (dashboard.disclosureVersion === AssessmentDisclosureVersion.V1) return null;

  const { workbench } = dashboard;
  if (workbench.kind !== WorkbenchDisclosureKind.Available) return null;
  const { metrics, reasoning } = workbench;
  if (metrics.promptCount === 0 && metrics.agentTurnCount === 0) return null;

  const dimensions = computePromptDimensionMeans(workbench.prompts);

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <h2 className="text-sm font-medium">How they worked</h2>
        {dimensions === null ? null : <PromptDimensionBars dimensions={dimensions} />}
        <BehaviorLine metrics={metrics} />
        {reasoning === null ? null : <ReasoningSummary reasoning={reasoning} />}
        <p className="text-muted-foreground text-xs">
          Workbench signals — advisory. Observed behavior, not a score; the human
          review decides.
        </p>
      </CardContent>
    </Card>
  );
}
