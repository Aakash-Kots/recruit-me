"use client";

import { useState } from "react";
import { RecordingMomentJumpButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/recording-moment-jump-button";
import {
  DECISION_POINT_SOURCE_LABELS,
  OBSERVED_DECISION_OUTCOME_LABELS,
  REVIEW_DEPTH_LABELS,
} from "@/lib/constants/recording-observations";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type { ObservedWorkflowRunDetail } from "@/lib/types/assessment-evals";
import type {
  StoredObservedDecision,
  StoredUnhookedAgentMoment,
} from "@/lib/types/recording-observations";
import { Badge } from "@/shadcn-components/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The review-depth filter's choices beyond the depths themselves. */
enum DecisionReviewFilter {
  All = "all",
  /** Decisions the footage never showed an answer for. */
  Unobserved = "unobserved",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObservedWorkflowDecisionListProps = {
  recording: ObservedWorkflowRunDetail;
};

type ReviewFilter = DecisionReviewFilter | ReviewDepth;

type ReviewFilterOption = {
  value: ReviewFilter;
  label: string;
};

type DecisionRowProps = {
  decision: StoredObservedDecision;
  recording: ObservedWorkflowRunDetail;
};

type UnhookedMomentRowProps = {
  moment: StoredUnhookedAgentMoment;
  recording: ObservedWorkflowRunDetail;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REVIEW_FILTER_OPTIONS: readonly ReviewFilterOption[] = [
  { value: DecisionReviewFilter.All, label: "All reviews" },
  ...Object.values(ReviewDepth).map((depth) => ({ value: depth, label: REVIEW_DEPTH_LABELS[depth] })),
  { value: DecisionReviewFilter.Unobserved, label: "Unobserved" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A path or tool says what was decided better than the source alone, so it leads.
function DecisionRow({ decision, recording }: DecisionRowProps) {
  const subject = [
    DECISION_POINT_SOURCE_LABELS[decision.source],
    ...(decision.toolName === null ? [] : [decision.toolName]),
    ...decision.paths,
  ].join(" · ");

  return (
    <ListBoxRow>
      <span className="text-muted-foreground shrink-0 self-start pt-0.5 font-mono text-xs tabular-nums">
        {formatRecordingOffset({
          at: new Date(decision.askedAt),
          clockStartedAt: recording.clockStartedAt,
        })}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium">{subject}</span>
          <Badge variant="secondary">
            {decision.reviewDepth === null ? "Unobserved" : REVIEW_DEPTH_LABELS[decision.reviewDepth]}
          </Badge>
          <span className="text-muted-foreground text-xs">
            {OBSERVED_DECISION_OUTCOME_LABELS[decision.outcome]}
            {decision.latencyMs === null ? "" : ` after ${formatDurationMs(decision.latencyMs)}`}
          </span>
        </div>
        {decision.onScreen === null ? null : (
          <p className="text-muted-foreground text-sm text-pretty">{decision.onScreen}</p>
        )}
      </div>
      <RecordingMomentJumpButton
        at={new Date(decision.askedAt)}
        isFootageDeleted={recording.footageDeletedAt !== null}
      />
    </ListBoxRow>
  );
}

function UnhookedMomentRow({ moment, recording }: UnhookedMomentRowProps) {
  return (
    <ListBoxRow>
      <span className="text-muted-foreground shrink-0 self-start pt-0.5 font-mono text-xs tabular-nums">
        {formatRecordingOffset({ at: new Date(moment.at), clockStartedAt: recording.clockStartedAt })}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium">{moment.tool}</span>
          <Badge variant="secondary">{REVIEW_DEPTH_LABELS[moment.reviewDepth]}</Badge>
        </div>
        <p className="text-muted-foreground text-sm text-pretty">{moment.description}</p>
      </div>
      <RecordingMomentJumpButton
        at={new Date(moment.at)}
        isFootageDeleted={recording.footageDeletedAt !== null}
      />
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Agent use no hook reported is kept apart and folded: it was only seen, never
// confirmed by telemetry, so it never mixes with the decisions graded on.
/** Every agent decision the footage showed, filterable by how closely it was reviewed. */
export function ObservedWorkflowDecisionList({ recording }: ObservedWorkflowDecisionListProps) {
  const [filter, setFilter] = useState<ReviewFilter>(DecisionReviewFilter.All);
  const decisions = recording.observations.flatMap((observation) => observation.decisions);
  const unhookedMoments = recording.observations.flatMap(
    (observation) => observation.unhookedAgentMoments,
  );
  const shownDecisions = decisions.filter(
    (decision) =>
      filter === DecisionReviewFilter.All ||
      (filter === DecisionReviewFilter.Unobserved
        ? decision.reviewDepth === null
        : decision.reviewDepth === filter),
  );

  return (
    <div className="flex flex-col gap-3">
      {decisions.length === 0 ? (
        <p className="text-muted-foreground text-sm">No agent decisions were observed.</p>
      ) : (
        <ListBox>
          <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
            <span className="text-muted-foreground text-sm tabular-nums">
              {shownDecisions.length} of {decisions.length}
            </span>
            <Select
              value={filter}
              onValueChange={(value) =>
                setFilter(
                  REVIEW_FILTER_OPTIONS.find((option) => option.value === value)?.value ??
                    DecisionReviewFilter.All,
                )
              }
            >
              <SelectTrigger size="sm" aria-label="Filter by review" className="cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REVIEW_FILTER_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="cursor-pointer">
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ListBoxHeader>
          <ListBoxRows>
            {shownDecisions.map((decision) => (
              <DecisionRow key={decision.key} decision={decision} recording={recording} />
            ))}
          </ListBoxRows>
        </ListBox>
      )}
      {unhookedMoments.length === 0 ? null : (
        <SectionDisclosure label={`Seen on screen only (${unhookedMoments.length})`}>
          <ListBox>
            <ListBoxRows>
              {unhookedMoments.map((moment) => (
                <UnhookedMomentRow key={moment.key} moment={moment} recording={recording} />
              ))}
            </ListBoxRows>
          </ListBox>
        </SectionDisclosure>
      )}
    </div>
  );
}
