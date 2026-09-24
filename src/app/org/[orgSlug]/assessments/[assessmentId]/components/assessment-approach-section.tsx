import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { ReasoningStrip } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/reasoning-strip";
import {
  REASONING_EDGE_KIND_LABELS,
  REASONING_STEP_FAMILY_BY_KIND,
  REASONING_STEP_FAMILY_FILLS,
  REASONING_STEP_KIND_LABELS,
} from "@/lib/constants/workbench";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { ReasoningEdgeKind } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildReasoningStrip } from "@/lib/helpers/workbench/build-reasoning-strip";
import { splitNarrativeLead } from "@/lib/helpers/workbench/split-narrative-lead";
import type {
  ReasoningEdge,
  ReasoningNode,
  ReasoningOpenThread,
} from "@/lib/schemas";
import type { ReasoningGraphView } from "@/lib/types/workbench";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentApproachCardProps = {
  reasoning: ReasoningGraphView | null;
  /** True while the assessment is still with the candidate, so reasoning may yet arrive. */
  isStillWorking: boolean;
};

type AssessmentApproachDetailProps = {
  reasoning: ReasoningGraphView;
};

type StepListProps = {
  steps: ReasoningNode[];
  edges: ReasoningEdge[];
  titleById: Map<string, string>;
};

type StepRowProps = {
  step: ReasoningNode;
  edges: ReasoningEdge[];
  titleById: Map<string, string>;
};

type OpenThreadListProps = {
  threads: ReasoningOpenThread[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only relations that break the running order are worth a line: "then" is
// implied by the list itself.
function StepRow({ step, edges, titleById }: StepRowProps) {
  const durationMs = Date.parse(step.endedAt) - Date.parse(step.startedAt);
  const relations = edges.flatMap((edge) => {
    const targetTitle = titleById.get(edge.to);
    return edge.from !== step.id ||
      edge.kind === ReasoningEdgeKind.Next ||
      targetTitle === undefined
      ? []
      : [{ ...edge, targetTitle }];
  });

  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-[2px]",
            REASONING_STEP_FAMILY_FILLS[
              REASONING_STEP_FAMILY_BY_KIND[step.kind]
            ],
          )}
        />
        {REASONING_STEP_KIND_LABELS[step.kind]}
      </span>
      <span className="truncate text-sm">{step.title}</span>
      <span className="text-muted-foreground font-mono text-xs tabular-nums">
        {Number.isNaN(durationMs)
          ? "—"
          : formatDurationMs(Math.max(0, durationMs))}
      </span>
      {relations.map((relation) => (
        <p
          key={`${relation.kind}-${relation.to}`}
          className="text-muted-foreground col-start-2 col-end-4 text-xs"
        >
          ↳ {REASONING_EDGE_KIND_LABELS[relation.kind]} “{relation.targetTitle}”
          {relation.note === null ? null : ` — ${relation.note}`}
        </p>
      ))}
    </li>
  );
}

function StepList({ steps, edges, titleById }: StepListProps) {
  return (
    <ol className="flex flex-col gap-2.5">
      {steps.map((step) => (
        <StepRow
          key={step.id}
          step={step}
          edges={edges}
          titleById={titleById}
        />
      ))}
    </ol>
  );
}

function OpenThreadList({ threads }: OpenThreadListProps) {
  return (
    <ul className="flex flex-col gap-1">
      {threads.map((thread) => (
        <li key={thread.title} className="text-sm">
          <span className="font-medium">{thread.title}</span>
          <span className="text-muted-foreground"> — {thread.summary}</span>
        </li>
      ))}
    </ul>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The narrative's first paragraph answers "how did they go about it" and the
// strip shows where the time went; every step and loose end waits in the sheet.
/** The overview card for approach: the narrative's lead paragraph and the reasoning time strip. */
export function AssessmentApproachCard({
  reasoning,
  isStillWorking,
}: AssessmentApproachCardProps) {
  if (reasoning === null || reasoning.nodes.length === 0) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.Approach}
        pill={{
          tone: StatusTone.Gray,
          label: isStillWorking ? "Building" : "Not available",
        }}
        note={
          isStillWorking
            ? "Reasoning is rebuilt from their activity as they work — check back soon."
            : "No reasoning was reconstructed from their activity."
        }
      />
    );
  }

  const strip = buildReasoningStrip(reasoning);
  const { lead } = splitNarrativeLead(reasoning.narrative);

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.Approach}
      answer={null}
      pill={{
        tone: StatusTone.Gray,
        label: pluralize(reasoning.nodes.length, "step"),
      }}
    >
      {lead.length === 0 ? null : (
        <div className="line-clamp-4 text-sm">
          <MarkdownContent content={lead} />
        </div>
      )}
      {strip === null ? null : <ReasoningStrip strip={strip} />}
    </AssessmentAnswerCard>
  );
}

/** The approach sheet: the whole narrative, every reasoning step in order, and the threads left open. */
export function AssessmentApproachDetail({
  reasoning,
}: AssessmentApproachDetailProps) {
  const steps = reasoning.nodes.toSorted(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
  );
  const titleById = new Map(steps.map((step) => [step.id, step.title]));

  return (
    <>
      {reasoning.narrative.trim().length === 0 ? null : (
        <AssessmentDetailBlock title="How they went about it">
          <div className="text-sm">
            <MarkdownContent content={reasoning.narrative} />
          </div>
        </AssessmentDetailBlock>
      )}
      <AssessmentDetailBlock title={`Steps (${steps.length})`}>
        <StepList steps={steps} edges={reasoning.edges} titleById={titleById} />
      </AssessmentDetailBlock>
      {reasoning.openThreads.length === 0 ? null : (
        <AssessmentDetailBlock title="Left unresolved">
          <OpenThreadList threads={reasoning.openThreads} />
        </AssessmentDetailBlock>
      )}
    </>
  );
}
