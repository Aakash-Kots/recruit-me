"use client";

import { ArrowClockwise } from "@phosphor-icons/react";
import { CandidateDecision } from "@/app/org/[orgSlug]/roles/[roleId]/components/candidate-decision";
import { CandidateIdentity } from "@/app/org/[orgSlug]/roles/[roleId]/components/candidate-identity";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import {
  RANKING_CONFIDENCE_DOTS,
  RANKING_CONFIDENCE_LABELS,
} from "@/lib/constants/ranking";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { cn } from "@/lib/helpers/common/cn";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { describeCohortRank } from "@/lib/helpers/ranking/rank-role-assessment-cohort";
import type {
  EfficiencyFigures,
  RankedCohortCandidate,
} from "@/lib/types/ranking";
import type { RoleGridCandidate } from "@/lib/types/roles";
import { Card } from "@/shadcn-components/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankedCandidateCardProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
  ranked: RankedCohortCandidate;
  /** The evals the cohort was ranked on, one bar each. */
  rankedOn: readonly AssessmentEval[];
  /** Whether the candidate's decision is on screen but not yet confirmed by the server. */
  isPending: boolean;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

type PercentileBarsProps = {
  ranked: RankedCohortCandidate;
  rankedOn: readonly AssessmentEval[];
};

type RankedCandidateFootnoteProps = {
  ranked: RankedCohortCandidate;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONFIDENCE_DOT_COUNT = Math.max(
  ...Object.values(RANKING_CONFIDENCE_DOTS),
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Efficiency figures a recruiter reads on the card: time used when timed, AI spend when company-paid. */
function describeEfficiency(efficiency: EfficiencyFigures): string[] {
  const { minutesUsed, timeLimitMinutes, aiSpentUsd } = efficiency;
  return [
    ...(minutesUsed === null || timeLimitMinutes === null
      ? []
      : [`${Math.round(minutesUsed)} min of ${timeLimitMinutes}`]),
    ...(aiSpentUsd === null ? [] : [`${formatUsd(aiSpentUsd)} AI`]),
  ];
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// An eval the candidate has no result on draws an empty track: it counted for
// the cohort, so leaving the row out would hide why they sit lower.
function PercentileBars({ ranked, rankedOn }: PercentileBarsProps) {
  return (
    <dl aria-label="Percentile in the cohort" className="flex flex-col gap-1.5">
      {rankedOn.map((entry) => {
        const percentile = ranked.percentiles.find(
          (candidatePercentile) => candidatePercentile.eval === entry,
        )?.percentile;
        return (
          <div
            key={entry}
            className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-3"
          >
            <dt className="text-muted-foreground truncate text-xs">
              {ASSESSMENT_EVAL_CATALOG[entry].label}
            </dt>
            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              {percentile === undefined ? null : (
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${percentile}%` }}
                />
              )}
            </div>
            <dd className="text-right font-mono text-xs tabular-nums">
              {percentile === undefined ? "—" : Math.round(percentile)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function RankedCandidateFootnote({ ranked }: RankedCandidateFootnoteProps) {
  const filledDots = RANKING_CONFIDENCE_DOTS[ranked.confidence];
  const confidenceLabel = RANKING_CONFIDENCE_LABELS[ranked.confidence];

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
      {describeEfficiency(ranked.efficiency).map((figure) => (
        <span key={figure} className="after:ml-2 after:content-['·']">
          {figure}
        </span>
      ))}
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            aria-label={confidenceLabel}
            className="flex cursor-default items-center gap-0.5"
          >
            {Array.from({ length: CONFIDENCE_DOT_COUNT }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "size-1.5 rounded-full",
                  index < filledDots ? "bg-primary" : "bg-muted",
                )}
              />
            ))}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-64">
          {confidenceLabel}: {formatPercent(ranked.unknownShare)} of the
          evidence couldn&apos;t be judged either way.
        </TooltipContent>
      </Tooltip>
      {ranked.staleEvals.length === 0 ? null : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              role="img"
              aria-label="Graded on an older version"
              className="flex cursor-default items-center"
            >
              <ArrowClockwise aria-hidden className="size-3.5" />
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {ranked.staleEvals
              .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label)
              .join(" and ")}{" "}
            {ranked.staleEvals.length === 1 ? "was" : "were"} graded on an older
            version. Re-run from the candidate&apos;s page.
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One ranked candidate: who they are, their place, a percentile bar per eval, and their decision. */
export function RankedCandidateCard({
  orgSlug,
  entry,
  ranked,
  rankedOn,
  isPending,
  onSetStatus,
}: RankedCandidateCardProps) {
  return (
    <Card
      aria-busy={isPending}
      className={cn("gap-3 p-4 transition-opacity", isPending && "opacity-60")}
    >
      <div className="flex items-start justify-between gap-3">
        <CandidateIdentity orgSlug={orgSlug} entry={entry} />
        <span
          title={ranked.isTied ? "Too close to call apart" : undefined}
          className="text-muted-foreground shrink-0 text-xs font-medium tabular-nums"
        >
          {describeCohortRank(ranked)}
          {ranked.isTied ? " ≈" : null}
        </span>
      </div>
      <PercentileBars ranked={ranked} rankedOn={rankedOn} />
      <div className="flex items-center justify-between gap-3">
        <RankedCandidateFootnote ranked={ranked} />
        <CandidateDecision status={entry.status} onSetStatus={onSetStatus} />
      </div>
    </Card>
  );
}
