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
import { useState } from "react";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import {
  ReasoningEdgeKind,
  ReasoningEvidenceKind,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { ReasoningEvidenceRef, ReasoningNode } from "@/lib/schemas";
import type { ReasoningGraphView } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { StatusLabel } from "@/shared-components/status-label";
import { Timeline, TimelineItem } from "@/shared-components/timeline";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchReasoningGraphProps = {
  reasoning: ReasoningGraphView;
};

type ReasoningHeaderProps = {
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

type OpenThreadsProps = {
  threads: ReasoningGraphView["openThreads"];
};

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

const EVIDENCE_CHIP_CLASSES =
  "border-border bg-muted/50 inline-flex h-5 items-center rounded-sm border px-1.5 font-mono text-xs";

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

function ReasoningHeader({ reasoning }: ReasoningHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <h3 className="text-sm font-semibold">Reasoning</h3>
      <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-right text-xs">
        <span>
          As of <LocalDateTime value={new Date(reasoning.asOf)} /> ·{" "}
          {reasoning.snapshotCount} snapshot
          {reasoning.snapshotCount === 1 ? "" : "s"}
        </span>
        {reasoning.isFinal ? null : (
          <StatusLabel tone={StatusTone.Green} label="In progress" />
        )}
      </div>
    </ListBoxHeader>
  );
}

// A session event links to its prompt anchor when one exists on the surface; a
// commit or message ref has no anchor here, so it renders as a plain label.
function EvidenceChip({ evidenceRef }: EvidenceChipProps) {
  const key = toReasoningEvidenceKey(evidenceRef);
  const label = evidenceLabel(evidenceRef);

  if (evidenceRef.kind === ReasoningEvidenceKind.SessionEvent) {
    return (
      <a
        href={`#prompt-${evidenceRef.eventId}`}
        className={cn(
          EVIDENCE_CHIP_CLASSES,
          "text-foreground hover:bg-muted focus-visible:ring-ring/50 cursor-pointer underline-offset-2 outline-none hover:underline focus-visible:ring-[3px]",
        )}
        title={key}
      >
        {label}
      </a>
    );
  }

  return (
    <span className={cn(EVIDENCE_CHIP_CLASSES, "text-muted-foreground")} title={key}>
      {label}
    </span>
  );
}

function EvidenceList({ heading, refs }: EvidenceListProps) {
  if (refs.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground text-xs font-medium">
        {heading}
      </span>
      <ul className="flex flex-wrap gap-1.5">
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
    <TimelineItem
      marker={
        <span className="bg-muted text-muted-foreground ring-background flex size-8 items-center justify-center rounded-full ring-3">
          <StepIcon aria-hidden className="size-4" />
        </span>
      }
    >
      <div className={cn("flex flex-col gap-1", isStall && "text-muted-foreground")}>
        <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium">{node.title}</span>
          <span className="text-muted-foreground text-xs tracking-wide uppercase">
            {node.kind}
          </span>
          <span className="text-muted-foreground font-mono text-xs">
            <LocalDateTime value={new Date(node.startedAt)} />
          </span>
          <StatusLabel
            tone={StatusTone.Gray}
            label={`${node.confidence} confidence`}
          />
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
              size="xs"
              className="text-muted-foreground -ml-2 cursor-pointer"
            >
              <CaretIcon aria-hidden />
              {isOpen ? "Hide detail" : "Show detail"}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-3 pt-1 pb-2">
            <p className="text-foreground text-sm text-pretty">{node.summary}</p>
            <EvidenceList heading="From what they did" refs={candidateRefs} />
            <EvidenceList heading="From the agent" refs={agentRefs} />
          </CollapsibleContent>
        </Collapsible>
      </div>
    </TimelineItem>
  );
}

function OpenThreads({ threads }: OpenThreadsProps) {
  if (threads.length === 0) return null;
  return (
    <div className="border-border flex flex-col gap-2 border-t px-4 py-3">
      <h4 className="text-sm font-semibold">Open threads</h4>
      <ul className="flex flex-col gap-1.5">
        {threads.map((thread) => (
          <li key={thread.title} className="text-sm">
            <span className="font-medium">{thread.title}</span>
            <span className="text-muted-foreground"> — {thread.summary}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The cumulative, evidence-cited reasoning graph as a timeline in a box. */
export function WorkbenchReasoningGraph({
  reasoning,
}: WorkbenchReasoningGraphProps) {
  if (reasoning.nodes.length === 0) {
    return (
      <ListBox>
        <ReasoningHeader reasoning={reasoning} />
        <p className="text-muted-foreground px-4 py-6 text-center text-sm">
          No reasoning has been reconstructed yet.
        </p>
        <ListBoxFooter>{ADVISORY}</ListBoxFooter>
      </ListBox>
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
    <ListBox>
      <ReasoningHeader reasoning={reasoning} />

      <div className="flex flex-col gap-3 px-4 py-3">
        {reasoning.narrative.trim().length === 0 ? null : (
          <div className="text-sm">
            <MarkdownContent content={reasoning.narrative} />
          </div>
        )}

        <Timeline>
          {orderedNodes.map((node) => (
            <ReasoningNodeItem
              key={node.id}
              node={node}
              relations={relationsByNode.get(node.id) ?? []}
            />
          ))}
        </Timeline>
      </div>

      <OpenThreads threads={reasoning.openThreads} />

      <ListBoxFooter>
        <span className="text-pretty">{ADVISORY}</span>
      </ListBoxFooter>
    </ListBox>
  );
}
