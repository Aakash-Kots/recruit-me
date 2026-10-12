"use client";

import { CaretRight, Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { RankedCandidateCard } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/ranked-candidate-card";
import { RankingPresetPicker } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/ranking-preset-picker";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import {
  RANKING_OPEN_TIERS,
  RANKING_TIER_LABELS,
  RANKING_TIER_ORDER,
  RANKING_WEIGHT_PRESET_LABELS,
} from "@/lib/constants/ranking";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  CriteriaHealthKind,
  type RankingTier,
  type RankingWeightPreset,
} from "@/lib/enums/ranking";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { StatusTone } from "@/lib/enums/status";
import { describeCohortRank } from "@/lib/helpers/ranking/rank-role-assessment-cohort";
import { describeRankingWeights } from "@/lib/helpers/ranking/ranking-weights";
import type {
  CriteriaHealthFlag,
  RankedCohortCandidate,
  RankedCohortResult,
} from "@/lib/types/ranking";
import type { RoleGridCandidate } from "@/lib/types/roles";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { AlertBanner } from "@/shared-components/alert-banner";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankedCohortProps = {
  orgSlug: string;
  cohort: RankedCohortResult;
  /** Collected attempts, ranked or not, for the header's count. */
  submittedCount: number;
  preset: RankingWeightPreset;
  /** Managers on a live assessment get the picker; everyone else reads the preset. */
  canChangePreset: boolean;
  onPresetChange: (preset: RankingWeightPreset) => void;
  /** The candidates the filter leaves on screen; a ranked card outside it is hidden, never re-ranked. */
  visibleCandidatesById: ReadonlyMap<string, RoleGridCandidate>;
  pendingRoleCandidateIds: ReadonlySet<string>;
  onSetStatus: (roleCandidateId: string, status: RoleCandidateStatus) => void;
};

type RankedCohortHeaderProps = {
  rankedOn: readonly AssessmentEval[];
  submittedCount: number;
  preset: RankingWeightPreset;
  canChangePreset: boolean;
  onPresetChange: (preset: RankingWeightPreset) => void;
};

type CriteriaHealthBannerProps = {
  flags: readonly CriteriaHealthFlag[];
  onDismiss: () => void;
};

type LaneMember = {
  ranked: RankedCohortCandidate;
  entry: RoleGridCandidate;
};

type TierLaneProps = {
  orgSlug: string;
  tier: RankingTier;
  members: readonly LaneMember[];
  rankedOn: readonly AssessmentEval[];
  pendingRoleCandidateIds: ReadonlySet<string>;
  onSetStatus: (roleCandidateId: string, status: RoleCandidateStatus) => void;
};

type LaneCardsProps = Omit<TierLaneProps, "tier">;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One flagged criterion as a sentence a recruiter can act on. */
function describeCriteriaHealthFlag(flag: CriteriaHealthFlag): string {
  return flag.kind === CriteriaHealthKind.MostlyMissed
    ? `Almost no one meets “${flag.text}” (${flag.missedCount} of ${flag.countedCount} missed).`
    : `Almost everyone meets “${flag.text}” (${flag.metCount} of ${flag.countedCount} met), so it doesn't separate anyone.`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RankedCohortHeader({
  rankedOn,
  submittedCount,
  preset,
  canChangePreset,
  onPresetChange,
}: RankedCohortHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold">
          Ranked on{" "}
          {rankedOn
            .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label)
            .join(" + ")}
        </h2>
        <p className="text-muted-foreground text-xs">
          {submittedCount} submitted · {describeRankingWeights(preset)}
        </p>
      </div>
      {canChangePreset ? (
        <RankingPresetPicker value={preset} onChange={onPresetChange} />
      ) : (
        <span className="text-muted-foreground text-xs">
          Weights: {RANKING_WEIGHT_PRESET_LABELS[preset]}
        </span>
      )}
    </div>
  );
}

function CriteriaHealthBanner({ flags, onDismiss }: CriteriaHealthBannerProps) {
  return (
    <AlertBanner tone={StatusTone.Amber} icon={Warning} onDismiss={onDismiss}>
      <div className="flex flex-col gap-1">
        {flags.map((flag) => (
          <p key={flag.text}>{describeCriteriaHealthFlag(flag)}</p>
        ))}
        <p className="text-muted-foreground text-xs">
          Read from the code, not run. Check the criterion before rejecting on
          it.
        </p>
      </div>
    </AlertBanner>
  );
}

function LaneCards({
  orgSlug,
  members,
  rankedOn,
  pendingRoleCandidateIds,
  onSetStatus,
}: LaneCardsProps) {
  return (
    <div className="grid gap-2 lg:grid-cols-2">
      {members.map(({ ranked, entry }) => (
        <RankedCandidateCard
          key={ranked.roleCandidateId}
          orgSlug={orgSlug}
          entry={entry}
          ranked={ranked}
          rankedOn={rankedOn}
          isPending={pendingRoleCandidateIds.has(ranked.roleCandidateId)}
          onSetStatus={(status) => onSetStatus(ranked.roleCandidateId, status)}
        />
      ))}
    </div>
  );
}

// The lower lanes start folded to one line of names, so the top of the
// cohort is what a recruiter reads first.
function TierLane({ tier, ...laneProps }: TierLaneProps) {
  const heading = (
    <span className="flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
      {RANKING_TIER_LABELS[tier]}
      <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center font-medium">
        {laneProps.members.length}
      </span>
    </span>
  );

  if (RANKING_OPEN_TIERS.includes(tier)) {
    return (
      <section
        aria-label={RANKING_TIER_LABELS[tier]}
        className="flex flex-col gap-2"
      >
        <div className="border-border border-b pb-1.5">{heading}</div>
        <LaneCards {...laneProps} />
      </section>
    );
  }

  return (
    <Collapsible asChild>
      <section
        aria-label={RANKING_TIER_LABELS[tier]}
        className="flex flex-col gap-2"
      >
        <CollapsibleTrigger className="border-border group flex w-full cursor-pointer flex-col items-start gap-1 border-b pb-1.5 text-left">
          <span className="flex items-center gap-1.5">
            <CaretRight
              aria-hidden
              className="text-muted-foreground size-3 transition-transform group-data-[state=open]:rotate-90"
            />
            {heading}
          </span>
          <span className="text-muted-foreground text-xs group-data-[state=open]:hidden">
            {laneProps.members
              .map(
                ({ ranked, entry }) =>
                  `${entry.candidate.name} ${describeCohortRank(ranked)}`,
              )
              .join("  ·  ")}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <LaneCards {...laneProps} />
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A ranked cohort as tier lanes under a header naming the evals and weights, with any criteria worth a second look. */
export function RankedCohort({
  orgSlug,
  cohort,
  submittedCount,
  preset,
  canChangePreset,
  onPresetChange,
  visibleCandidatesById,
  pendingRoleCandidateIds,
  onSetStatus,
}: RankedCohortProps) {
  const [isHealthDismissed, setIsHealthDismissed] = useState(false);

  const lanes = RANKING_TIER_ORDER.map((tier) => ({
    tier,
    members: cohort.candidates.flatMap((ranked): LaneMember[] => {
      const entry = visibleCandidatesById.get(ranked.roleCandidateId);
      return ranked.tier === tier && entry !== undefined
        ? [{ ranked, entry }]
        : [];
    }),
  })).filter((lane) => lane.members.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <RankedCohortHeader
        rankedOn={cohort.rankedOn}
        submittedCount={submittedCount}
        preset={preset}
        canChangePreset={canChangePreset}
        onPresetChange={onPresetChange}
      />
      {isHealthDismissed || cohort.criteriaHealth.length === 0 ? null : (
        <CriteriaHealthBanner
          flags={cohort.criteriaHealth}
          onDismiss={() => setIsHealthDismissed(true)}
        />
      )}
      {lanes.map((lane) => (
        <TierLane
          key={lane.tier}
          orgSlug={orgSlug}
          tier={lane.tier}
          members={lane.members}
          rankedOn={cohort.rankedOn}
          pendingRoleCandidateIds={pendingRoleCandidateIds}
          onSetStatus={onSetStatus}
        />
      ))}
    </div>
  );
}
