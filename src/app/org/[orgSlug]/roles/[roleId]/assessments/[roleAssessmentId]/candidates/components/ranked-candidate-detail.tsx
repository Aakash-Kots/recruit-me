"use client";

import {
  ArrowClockwise,
  ArrowRight,
  CheckCircle,
  CircleHalf,
  type Icon,
  MinusCircle,
  Question,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RoleCandidateDecisionMenu } from "@/app/org/[orgSlug]/components/role-candidate-decision-menu";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_LEVEL_LABELS,
  STEERING_DIMENSIONS,
} from "@/lib/constants/assessment-evals";
import {
  RANKING_CONFIDENCE_DOTS,
  RANKING_CONFIDENCE_LABELS,
  RANKING_TIED_RANK_HINT,
  RANKING_TIER_DOT_CLASSES,
  RANKING_TIER_LABELS,
} from "@/lib/constants/ranking";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_STATUS_TONES,
} from "@/lib/constants/role-candidates";
import { STATUS_TONE_TEXT_CLASSES } from "@/lib/constants/status";
import {
  CRITERION_VERDICT_LABELS,
  CRITERION_VERDICT_TONES,
} from "@/lib/constants/success-criteria";
import {
  AssessmentEval,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { AvatarSize } from "@/lib/enums/avatar";
import {
  RoleCandidateDecisionMenuTriggerKind,
  type RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { cn } from "@/lib/helpers/common/cn";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { formatOrdinal } from "@/lib/helpers/common/format-ordinal";
import { describeCohortRank } from "@/lib/helpers/ranking/rank-role-assessment-cohort";
import {
  buildOrgAssessmentEvalRoute,
  buildOrgAssessmentRoute,
  buildOrgRoleCandidateRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  CohortCandidateInput,
  CohortCodeResult,
  CohortCriterionVerdict,
  CohortSteeringResult,
  EfficiencyFigures,
  RankedCohortCandidate,
} from "@/lib/types/ranking";
import type { RoleGridCandidate } from "@/lib/types/roles";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankedCandidateDetailProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
  ranked: RankedCohortCandidate;
  /** The ranking inputs behind the rank, for the eval captions and criteria. */
  input: CohortCandidateInput;
  /** The evals the cohort was ranked on, one row each. */
  rankedOn: readonly AssessmentEval[];
  /** How many candidates the cohort ranked, for "3rd of 11". */
  rankedCount: number;
  /** Whether the candidate's decision is on screen but not yet confirmed by the server. */
  isPending: boolean;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

type DetailHeaderProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
  ranked: RankedCohortCandidate;
  rankedCount: number;
};

type EvalRowProps = {
  orgSlug: string;
  assessmentEval: AssessmentEval;
  assessmentId: string;
  /** Null when the candidate has no result on this eval. */
  percentile: number | null;
  caption: string;
};

type StatProps = {
  label: string;
  children: ReactNode;
};

type StatStripProps = {
  ranked: RankedCohortCandidate;
};

type StaleEvalsNoteProps = {
  staleEvals: readonly AssessmentEval[];
};

type CriteriaChecklistProps = {
  verdicts: readonly CohortCriterionVerdict[];
};

type DetailActionsProps = {
  orgSlug: string;
  assessmentId: string;
  status: RoleCandidateStatus;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONFIDENCE_DOT_COUNT = Math.max(
  ...Object.values(RANKING_CONFIDENCE_DOTS),
);

const ISSUE_SEVERITY_WORDS: Readonly<Record<CodeEvalIssueSeverity, string>> = {
  [CodeEvalIssueSeverity.High]: "high",
  [CodeEvalIssueSeverity.Medium]: "medium",
  [CodeEvalIssueSeverity.Low]: "low",
};

const VERDICT_ICONS: Readonly<Record<CriterionVerdict, Icon>> = {
  [CriterionVerdict.Met]: CheckCircle,
  [CriterionVerdict.PartlyMet]: CircleHalf,
  [CriterionVerdict.Missed]: XCircle,
  [CriterionVerdict.NotApplicable]: MinusCircle,
  [CriterionVerdict.Unverified]: Question,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A Code result as its level out of the scale and its issues by severity. */
function describeCodeResult({
  level,
  issueSeverities,
}: CohortCodeResult): string {
  const levelText = `Level ${level} of ${ASSESSMENT_EVAL_LEVEL_LABELS.length}`;
  if (issueSeverities === null) return levelText;
  if (issueSeverities.length === 0) return `${levelText} · no issues`;

  const counts = Object.values(CodeEvalIssueSeverity).flatMap((severity) => {
    const count = issueSeverities.filter((entry) => entry === severity).length;
    return count === 0 ? [] : [`${count} ${ISSUE_SEVERITY_WORDS[severity]}`];
  });
  return `${levelText} · ${counts.join(", ")} ${issueSeverities.length === 1 ? "issue" : "issues"}`;
}

/** A Steering result as each dimension's level, a dash where too little counted to judge it. */
function describeSteeringResult({ dimensions }: CohortSteeringResult): string {
  return STEERING_DIMENSIONS.map(({ key, label }) => {
    const level = dimensions.find((entry) => entry.key === key)?.level ?? null;
    return `${label} ${level === null ? "–" : `${level}/${ASSESSMENT_EVAL_LEVEL_LABELS.length}`}`;
  }).join(" · ");
}

/** The line under an eval's bar: what its result was made of, or that there is none. */
function describeEvalResult(
  assessmentEval: AssessmentEval,
  input: CohortCandidateInput,
): string {
  if (assessmentEval === AssessmentEval.Code) {
    return input.code === null ? "No result" : describeCodeResult(input.code);
  }
  return input.steering === null
    ? "No result"
    : describeSteeringResult(input.steering);
}

/** Time used against the limit when timed, alone when not, a dash when unknown. */
function describeTimeUsed({
  minutesUsed,
  timeLimitMinutes,
}: EfficiencyFigures): string {
  if (minutesUsed === null) return "—";
  const minutes = Math.round(minutesUsed);
  return timeLimitMinutes === null
    ? `${minutes} min`
    : `${minutes} of ${timeLimitMinutes} min`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DetailHeader({
  orgSlug,
  entry,
  ranked,
  rankedCount,
}: DetailHeaderProps) {
  const { candidate } = entry;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <UserAvatar
          name={candidate.name}
          image={candidate.image}
          size={AvatarSize.Lg}
        />
        <div className="flex min-w-0 flex-col">
          <Link
            href={buildOrgRoleCandidateRoute({
              slug: orgSlug,
              roleCandidateId: entry.roleCandidateId,
            })}
            className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-lg font-semibold outline-none focus-visible:ring-[3px]"
          >
            {candidate.name}
          </Link>
          {candidate.headline === null ? null : (
            <span className="text-muted-foreground truncate text-sm">
              {candidate.headline}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-4xl leading-none font-semibold tracking-tight tabular-nums">
          {Math.round(ranked.composite)}
        </span>
        <span className="text-muted-foreground flex items-center gap-1.5 text-xs whitespace-nowrap">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              RANKING_TIER_DOT_CLASSES[ranked.tier],
            )}
          />
          <span className="text-foreground font-medium">
            {RANKING_TIER_LABELS[ranked.tier]}
          </span>
          <span title={ranked.isTied ? RANKING_TIED_RANK_HINT : undefined}>
            · {describeCohortRank(ranked)} of {rankedCount}
          </span>
        </span>
      </div>
    </div>
  );
}

// An eval the candidate has no result on draws an empty track: it counted for
// the cohort, so leaving the row out would hide why they sit lower.
function EvalRow({
  orgSlug,
  assessmentEval,
  assessmentId,
  percentile,
  caption,
}: EvalRowProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Link
          href={buildOrgAssessmentEvalRoute({
            slug: orgSlug,
            assessmentId,
            eval: assessmentEval,
          })}
          className="hover:text-primary cursor-pointer text-sm font-medium"
        >
          {ASSESSMENT_EVAL_CATALOG[assessmentEval].label}
        </Link>
        <span className="text-muted-foreground text-xs">
          {percentile === null ? (
            "—"
          ) : (
            <>
              <span className="text-foreground font-mono text-sm tabular-nums">
                {formatOrdinal(Math.round(percentile))}
              </span>{" "}
              percentile
            </>
          )}
        </span>
      </div>
      <div className="bg-muted h-2 overflow-hidden rounded-full">
        {percentile === null ? null : (
          <div
            className="bg-primary h-full rounded-full"
            style={{ width: `${percentile}%` }}
          />
        )}
      </div>
      <span className="text-muted-foreground text-xs">{caption}</span>
    </div>
  );
}

function Stat({ label, children }: StatProps) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function StatStrip({ ranked }: StatStripProps) {
  const filledDots = RANKING_CONFIDENCE_DOTS[ranked.confidence];
  const confidenceLabel = RANKING_CONFIDENCE_LABELS[ranked.confidence];

  return (
    <dl className="border-border grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-4">
      <Stat label="Time">{describeTimeUsed(ranked.efficiency)}</Stat>
      <Stat label="AI spend">
        {ranked.efficiency.aiSpentUsd === null
          ? "—"
          : formatUsd(ranked.efficiency.aiSpentUsd)}
      </Stat>
      <Stat label="Evidence">
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex cursor-default items-center gap-1.5">
              <span aria-hidden className="flex items-center gap-0.5">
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
              {confidenceLabel}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            How much of the ranking rests on evidence the evals could read.
          </TooltipContent>
        </Tooltip>
      </Stat>
      <Stat label="Unjudged">
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-default">
              {formatPercent(ranked.unknownShare)}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {formatPercent(ranked.unknownShare)} of the evidence couldn&apos;t
            be judged either way.
          </TooltipContent>
        </Tooltip>
      </Stat>
    </dl>
  );
}

function StaleEvalsNote({ staleEvals }: StaleEvalsNoteProps) {
  return (
    <p className="text-status-amber flex items-center gap-1.5 text-xs">
      <ArrowClockwise aria-hidden className="size-3.5 shrink-0" />
      {staleEvals
        .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label)
        .join(" and ")}{" "}
      {staleEvals.length === 1 ? "was" : "were"} graded on an older version.
      Re-run from the candidate&apos;s page.
    </p>
  );
}

function CriteriaChecklist({ verdicts }: CriteriaChecklistProps) {
  const metCount = verdicts.filter(
    (entry) => entry.verdict === CriterionVerdict.Met,
  ).length;

  return (
    <section aria-label="Success criteria" className="flex flex-col gap-2">
      <h3 className="flex items-baseline gap-2 text-sm font-medium">
        Success criteria
        <span className="text-muted-foreground text-xs font-normal tabular-nums">
          {metCount} of {verdicts.length} met
        </span>
      </h3>
      <ul className="flex flex-col gap-1.5">
        {verdicts.map((entry) => {
          const VerdictIcon = VERDICT_ICONS[entry.verdict];
          return (
            <li key={entry.text} className="flex items-start gap-2 text-sm">
              <VerdictIcon
                weight="fill"
                role="img"
                aria-label={CRITERION_VERDICT_LABELS[entry.verdict]}
                className={cn(
                  "mt-0.5 size-4 shrink-0",
                  STATUS_TONE_TEXT_CLASSES[
                    CRITERION_VERDICT_TONES[entry.verdict]
                  ],
                )}
              />
              {entry.text}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DetailActions({
  orgSlug,
  assessmentId,
  status,
  onSetStatus,
}: DetailActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <StatusLabel
        tone={ROLE_CANDIDATE_STATUS_TONES[status]}
        label={ROLE_CANDIDATE_STATUS_LABELS[status]}
      />
      <RoleCandidateDecisionMenu
        trigger={{
          kind: RoleCandidateDecisionMenuTriggerKind.Labelled,
          label: "Decide",
        }}
        status={status}
        onSetStatus={onSetStatus}
      />
      <Link
        href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId })}
        className="text-muted-foreground hover:text-foreground ml-auto flex cursor-pointer items-center gap-1 text-sm"
      >
        Full report
        <ArrowRight aria-hidden className="size-3.5" />
      </Link>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The selected ranked candidate's evidence: score and place, a row per eval, effort, criteria, and their decision. */
export function RankedCandidateDetail({
  orgSlug,
  entry,
  ranked,
  input,
  rankedOn,
  rankedCount,
  isPending,
  onSetStatus,
}: RankedCandidateDetailProps) {
  return (
    <article
      aria-busy={isPending}
      aria-label={entry.candidate.name}
      className={cn(
        "border-border bg-card flex flex-col gap-6 rounded-xl border p-6 transition-opacity",
        isPending && "opacity-60",
      )}
    >
      <DetailHeader
        orgSlug={orgSlug}
        entry={entry}
        ranked={ranked}
        rankedCount={rankedCount}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        {rankedOn.map((assessmentEval) => (
          <EvalRow
            key={assessmentEval}
            orgSlug={orgSlug}
            assessmentEval={assessmentEval}
            assessmentId={ranked.assessmentId}
            percentile={
              ranked.percentiles.find(
                (candidatePercentile) =>
                  candidatePercentile.eval === assessmentEval,
              )?.percentile ?? null
            }
            caption={describeEvalResult(assessmentEval, input)}
          />
        ))}
      </div>
      <StatStrip ranked={ranked} />
      {ranked.staleEvals.length === 0 ? null : (
        <StaleEvalsNote staleEvals={ranked.staleEvals} />
      )}
      {input.criterionVerdicts.length === 0 ? null : (
        <CriteriaChecklist verdicts={input.criterionVerdicts} />
      )}
      <DetailActions
        orgSlug={orgSlug}
        assessmentId={ranked.assessmentId}
        status={entry.status}
        onSetStatus={onSetStatus}
      />
    </article>
  );
}
