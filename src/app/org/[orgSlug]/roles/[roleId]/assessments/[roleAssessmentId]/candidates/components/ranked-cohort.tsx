"use client";

import { Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { RankedCandidateDetail } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/ranked-candidate-detail";
import { RankingPresetPicker } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/ranking-preset-picker";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import {
  RANKING_TIED_RANK_HINT,
  RANKING_TIER_DOT_CLASSES,
  RANKING_TIER_LABELS,
  RANKING_WEIGHT_PRESET_LABELS,
} from "@/lib/constants/ranking";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_STATUS_TONES,
} from "@/lib/constants/role-candidates";
import { STATUS_TONE_TEXT_CLASSES } from "@/lib/constants/status";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AvatarSize } from "@/lib/enums/avatar";
import {
  CriteriaHealthKind,
  type RankingWeightPreset,
} from "@/lib/enums/ranking";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { cn } from "@/lib/helpers/common/cn";
import { describeRankingWeights } from "@/lib/helpers/ranking/ranking-weights";
import type {
  CohortCandidateInput,
  CriteriaHealthFlag,
  RankedCohortCandidate,
  RankedCohortResult,
} from "@/lib/types/ranking";
import type { RoleGridCandidate } from "@/lib/types/roles";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankedCohortProps = {
  orgSlug: string;
  cohort: RankedCohortResult;
  /** Each submitted candidate's ranking inputs, by role candidate. */
  inputsById: ReadonlyMap<string, CohortCandidateInput>;
  /** Collected attempts, ranked or not, for the header's count. */
  submittedCount: number;
  preset: RankingWeightPreset;
  /** Managers on a live assessment get the picker; everyone else reads the preset. */
  canChangePreset: boolean;
  onPresetChange: (preset: RankingWeightPreset) => void;
  /** The candidates the filter leaves on screen; a ranked row outside it is hidden, never re-ranked. */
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

type CriteriaHealthNoteProps = {
  flags: readonly CriteriaHealthFlag[];
};

type RankedMember = {
  ranked: RankedCohortCandidate;
  entry: RoleGridCandidate;
  input: CohortCandidateInput;
};

type RankedListRowProps = {
  member: RankedMember;
  isSelected: boolean;
  isPending: boolean;
  onSelect: () => void;
};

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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-muted-foreground text-xs">
        <span className="text-foreground font-medium">
          Ranked on{" "}
          {rankedOn
            .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label)
            .join(" + ")}
        </span>
        {" · "}
        {submittedCount} submitted · {describeRankingWeights(preset)}
      </p>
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

function CriteriaHealthNote({ flags }: CriteriaHealthNoteProps) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <Warning
        aria-hidden
        weight="fill"
        className="text-status-amber mt-px size-3.5 shrink-0"
      />
      <p className="text-muted-foreground">
        {flags.map((flag) => (
          <span key={flag.text} className="text-foreground">
            {describeCriteriaHealthFlag(flag)}{" "}
          </span>
        ))}
        Read from the code, not run. Check the criterion before rejecting on it.
      </p>
    </div>
  );
}

// A raw button: the row is a selectable list item, not a styled action.
function RankedListRow({
  member,
  isSelected,
  isPending,
  onSelect,
}: RankedListRowProps) {
  const { ranked, entry } = member;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors outline-none focus-visible:ring-[3px]",
        isSelected ? "bg-muted" : "hover:bg-muted/50",
        isPending && "opacity-60",
      )}
    >
      <span
        title={ranked.isTied ? RANKING_TIED_RANK_HINT : undefined}
        className="text-muted-foreground w-6 shrink-0 font-mono text-xs tabular-nums"
      >
        {ranked.rank}
        {ranked.isTied ? "=" : null}
      </span>
      <UserAvatar
        name={entry.candidate.name}
        image={entry.candidate.image}
        size={AvatarSize.Sm}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">
          {entry.candidate.name}
        </span>
        {entry.status === RoleCandidateStatus.Active ? null : (
          <span
            className={cn(
              "text-xs",
              STATUS_TONE_TEXT_CLASSES[
                ROLE_CANDIDATE_STATUS_TONES[entry.status]
              ],
            )}
          >
            {ROLE_CANDIDATE_STATUS_LABELS[entry.status]}
          </span>
        )}
      </span>
      <span
        title={RANKING_TIER_LABELS[ranked.tier]}
        className={cn(
          "size-2 shrink-0 rounded-full",
          RANKING_TIER_DOT_CLASSES[ranked.tier],
        )}
      >
        <span className="sr-only">{RANKING_TIER_LABELS[ranked.tier]}</span>
      </span>
      <span className="w-8 shrink-0 text-right text-sm font-semibold tabular-nums">
        {Math.round(ranked.composite)}
      </span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Selection falls back to the top visible row, so filtering out the selected
// candidate moves the panel rather than emptying it.
/** A ranked cohort as a compact list beside the selected candidate's evidence, under the evals, weights and any criteria worth a second look. */
export function RankedCohort({
  orgSlug,
  cohort,
  inputsById,
  submittedCount,
  preset,
  canChangePreset,
  onPresetChange,
  visibleCandidatesById,
  pendingRoleCandidateIds,
  onSetStatus,
}: RankedCohortProps) {
  const [selectedRoleCandidateId, setSelectedRoleCandidateId] = useState<
    string | null
  >(null);

  const members = cohort.candidates.flatMap((ranked): RankedMember[] => {
    const entry = visibleCandidatesById.get(ranked.roleCandidateId);
    const input = inputsById.get(ranked.roleCandidateId);
    return entry === undefined || input === undefined
      ? []
      : [{ ranked, entry, input }];
  });
  const selected =
    members.find(
      (member) => member.ranked.roleCandidateId === selectedRoleCandidateId,
    ) ?? members[0];

  return (
    <div className="flex flex-col gap-4">
      <RankedCohortHeader
        rankedOn={cohort.rankedOn}
        submittedCount={submittedCount}
        preset={preset}
        canChangePreset={canChangePreset}
        onPresetChange={onPresetChange}
      />
      {cohort.criteriaHealth.length === 0 ? null : (
        <CriteriaHealthNote flags={cohort.criteriaHealth} />
      )}
      {selected === undefined ? (
        <p className="border-border text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
          No ranked candidates match these filters.
        </p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <ol aria-label="Ranked candidates" className="flex flex-col gap-0.5">
            {members.map((member) => (
              <li key={member.ranked.roleCandidateId}>
                <RankedListRow
                  member={member}
                  isSelected={member === selected}
                  isPending={pendingRoleCandidateIds.has(
                    member.ranked.roleCandidateId,
                  )}
                  onSelect={() =>
                    setSelectedRoleCandidateId(member.ranked.roleCandidateId)
                  }
                />
              </li>
            ))}
          </ol>
          <div className="lg:sticky lg:top-4">
            <RankedCandidateDetail
              orgSlug={orgSlug}
              entry={selected.entry}
              ranked={selected.ranked}
              input={selected.input}
              rankedOn={cohort.rankedOn}
              rankedCount={cohort.candidates.length}
              isPending={pendingRoleCandidateIds.has(
                selected.ranked.roleCandidateId,
              )}
              onSetStatus={(status) =>
                onSetStatus(selected.ranked.roleCandidateId, status)
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
