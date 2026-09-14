"use client";

import {
  ArrowUUpLeft,
  Binoculars,
  Broom,
  Bug,
  CaretDown,
  CaretUp,
  CheckCircle,
  Code,
  GitFork,
  type Icon,
  MapTrifold,
  Pause,
  RocketLaunch,
} from "@phosphor-icons/react";
import { type VariantProps } from "class-variance-authority";
import { useState } from "react";
import {
  ReasoningConfidence,
  ReasoningEdgeKind,
  ReasoningEvidenceKind,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { ReasoningEvidenceRef, ReasoningNode } from "@/lib/schemas";
import type { ReasoningGraphView } from "@/lib/types/workbench";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchReasoningGraphProps = {
  reasoning: ReasoningGraphView;
};

type ReasoningNodeItemProps = {
  node: ReasoningNode;
  /** Non-`next` edges out of this node, resolved to the titles they point at. */
  relations: ResolvedRelation[];
};

type ResolvedRelation = {
  kind: ReasoningEdgeKind;
  targetTitle: string;
  note: string | null;
};

type EvidenceChipProps = {
  evidenceRef: ReasoningEvidenceRef;
};

type EvidenceListProps = {
  heading: string;
  refs: ReasoningEvidenceRef[];
};

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The fixed advisory the spec mandates: the graph is a description of recorded
// activity, never a grade, and reads as one wherever it is shown.
const ADVISORY =
  "A description of how the work unfolded, reconstructed from recorded activity and cited to it. Not a score or a hiring signal.";

/** One icon per step kind; `stall` stays muted so it never reads as a fault. */
const STEP_ICONS: Record<ReasoningStepKind, Icon> = {
  [ReasoningStepKind.Explore]: Binoculars,
  [ReasoningStepKind.Plan]: MapTrifold,
  [ReasoningStepKind.Decide]: GitFork,
  [ReasoningStepKind.Implement]: Code,
  [ReasoningStepKind.Verify]: CheckCircle,
  [ReasoningStepKind.Debug]: Bug,
  [ReasoningStepKind.Pivot]: ArrowUUpLeft,
  [ReasoningStepKind.Refactor]: Broom,
  [ReasoningStepKind.Ship]: RocketLaunch,
  [ReasoningStepKind.Stall]: Pause,
};

/** How each non-`next` edge reads as a connector beneath its source node. */
const EDGE_LABELS: Record<ReasoningEdgeKind, string> = {
  [ReasoningEdgeKind.Next]: "then",
  [ReasoningEdgeKind.Branch]: "branched to",
  [ReasoningEdgeKind.Pivot]: "pivoted to",
  [ReasoningEdgeKind.ReturnsTo]: "returned to",
  [ReasoningEdgeKind.Verifies]: "verified",
  [ReasoningEdgeKind.Fixes]: "fixed",
  [ReasoningEdgeKind.Revises]: "revised",
};

const CONFIDENCE_VARIANT: Record<ReasoningConfidence, BadgeVariant> = {
  [ReasoningConfidence.Low]: "outline",
  [ReasoningConfidence.Medium]: "secondary",
  [ReasoningConfidence.High]: "default",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An agent transcript row is the agent's act; everything else is the candidate's. */
function isAgentEvidence(ref: ReasoningEvidenceRef): boolean {
  return ref.kind === ReasoningEvidenceKind.AgentMessage;
}

/** A short human label for one evidence reference. */
function evidenceLabel(ref: ReasoningEvidenceRef): string {
  if (ref.kind === ReasoningEvidenceKind.Commit) {
    return `commit ${ref.sha.slice(0, 7)}`;
  }
  if (ref.kind === ReasoningEvidenceKind.AgentMessage) {
    return `message #${ref.ordinal}`;
  }
  return "activity";
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A session event links to its prompt anchor when one exists on the surface; a
// commit or message ref has no anchor here, so it renders as a plain label.
function EvidenceChip({ evidenceRef }: EvidenceChipProps) {
  const key = toReasoningEvidenceKey(evidenceRef);
  const label = evidenceLabel(evidenceRef);

  if (evidenceRef.kind === ReasoningEvidenceKind.SessionEvent) {
    return (
      <a
        href={`#prompt-${evidenceRef.eventId}`}
        className="text-muted-foreground hover:text-foreground cursor-pointer font-mono text-xs underline underline-offset-2"
        title={key}
      >
        {label}
      </a>
    );
  }

  return (
    <span className="text-muted-foreground font-mono text-xs" title={key}>
      {label}
    </span>
  );
}

function EvidenceList({ heading, refs }: EvidenceListProps) {
  if (refs.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs font-medium">
        {heading}
      </span>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {refs.map((evidenceRef) => (
          <li key={toReasoningEvidenceKey(evidenceRef)}>
            <EvidenceChip evidenceRef={evidenceRef} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReasoningNodeItem({ node, relations }: ReasoningNodeItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const CaretIcon = isOpen ? CaretUp : CaretDown;
  const StepIcon = STEP_ICONS[node.kind];
  const isStall = node.kind === ReasoningStepKind.Stall;

  const candidateRefs = node.evidence.filter((ref) => !isAgentEvidence(ref));
  const agentRefs = node.evidence.filter(isAgentEvidence);

  return (
    <li
      className={`flex flex-col gap-2 border-l-2 pl-3 ${
        isStall ? "text-muted-foreground" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StepIcon aria-hidden className="size-4" />
          <span className="text-sm font-medium">{node.title}</span>
          <span className="text-muted-foreground text-xs uppercase">
            {node.kind}
          </span>
        </div>
        <div className="text-muted-foreground flex items-center gap-2 font-mono text-xs">
          <LocalDateTime value={new Date(node.startedAt)} />
          <Badge variant={CONFIDENCE_VARIANT[node.confidence]}>
            {node.confidence}
          </Badge>
        </div>
      </div>

      {relations.map((relation, index) => (
        <p
          key={`${relation.kind}-${index}`}
          className="text-muted-foreground text-xs"
        >
          <span className="font-medium">{EDGE_LABELS[relation.kind]}</span>{" "}
          {relation.targetTitle}
          {relation.note === null ? null : ` — ${relation.note}`}
        </p>
      ))}

      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 cursor-pointer px-2 text-xs"
          >
            <CaretIcon aria-hidden className="size-3.5" />
            {isOpen ? "Hide detail" : "Show detail"}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-3 pt-2">
          <p className="text-sm text-pretty">{node.summary}</p>
          <EvidenceList heading="From what they did" refs={candidateRefs} />
          <EvidenceList heading="From the agent" refs={agentRefs} />
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The cumulative, evidence-cited reasoning graph as a vertical timeline. */
export function WorkbenchReasoningGraph({
  reasoning,
}: WorkbenchReasoningGraphProps) {
  if (reasoning.nodes.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No reasoning has been reconstructed yet.
      </p>
    );
  }

  const titleById = new Map(
    reasoning.nodes.map((node) => [node.id, node.title]),
  );
  const relationsByNode = new Map<string, ResolvedRelation[]>();
  for (const edge of reasoning.edges) {
    if (edge.kind === ReasoningEdgeKind.Next) continue;
    const targetTitle = titleById.get(edge.to);
    if (targetTitle === undefined) continue;
    relationsByNode.set(edge.from, [
      ...(relationsByNode.get(edge.from) ?? []),
      { kind: edge.kind, targetTitle, note: edge.note },
    ]);
  }

  const orderedNodes = [...reasoning.nodes].sort((a, b) =>
    a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span>
          As of <LocalDateTime value={new Date(reasoning.asOf)} />
        </span>
        <span>
          {reasoning.snapshotCount} snapshot
          {reasoning.snapshotCount === 1 ? "" : "s"}
        </span>
        {reasoning.isFinal ? null : (
          <span className="font-medium">in progress — more to come</span>
        )}
      </div>

      {reasoning.narrative.trim().length === 0 ? null : (
        <div className="text-sm">
          <MarkdownContent content={reasoning.narrative} />
        </div>
      )}

      <ol className="flex flex-col gap-3">
        {orderedNodes.map((node) => (
          <ReasoningNodeItem
            key={node.id}
            node={node}
            relations={relationsByNode.get(node.id) ?? []}
          />
        ))}
      </ol>

      {reasoning.openThreads.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium">Open threads</h4>
          <ul className="flex flex-col gap-2">
            {reasoning.openThreads.map((thread) => (
              <li key={thread.title} className="text-sm">
                <span className="font-medium">{thread.title}</span>
                <span className="text-muted-foreground">
                  {" "}
                  — {thread.summary}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-muted-foreground text-xs text-pretty">{ADVISORY}</p>
    </div>
  );
}
