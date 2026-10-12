"use client";

import {
  FunnelSimple,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { setWorkspaceRoleAssessmentRankingPreset } from "@/app/org/[orgSlug]/actions";
import { RankedCohort } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/ranked-cohort";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useRoleCandidateDecisions } from "@/hooks/use-role-candidate-decisions";
import { RANKING_MIN_COHORT } from "@/lib/constants/ranking";
import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import {
  CohortUnrankedReason,
  type RankingWeightPreset,
} from "@/lib/enums/ranking";
import { RoleAssessmentCandidateTab, RoleStatus } from "@/lib/enums/roles";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { rankRoleAssessmentCohort } from "@/lib/helpers/ranking/rank-role-assessment-cohort";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import { splitRoleCandidatesBySent } from "@/lib/helpers/roles/split-role-candidates-by-sent";
import type {
  CohortCandidateInput,
  RankedCohort as RankedCohortValue,
} from "@/lib/types/ranking";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
} from "@/lib/types/roles";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentCandidateListProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  roleStatus: RoleStatus;
  roleAssessment: RoleAssessmentSummary;
  /** Every candidate on the role, whatever the decision. */
  candidates: RoleGridCandidate[];
  /** Each submitted candidate's ranking inputs; null for an assessment that isn't ranked, a simulation. */
  cohort: CohortCandidateInput[] | null;
  searchHref: string;
  /** Whether the viewer can send the assessment and decide on candidates' sends. */
  canManage: boolean;
};

type CandidateTabPanelProps = {
  count: number;
  /** Shown in place of the list while the tab is empty. */
  emptyMessage: string;
  /** Sits above the list, such as why nobody can be sent it. */
  notice: string | null;
  children: ReactNode;
};

type GroupCandidatesByTabInput = {
  /** The visible sent candidates, after the filter. */
  sent: RoleGridCandidate[];
  notSent: RoleGridCandidate[];
  /** Null for an assessment that isn't ranked, which keeps every send under one tab. */
  cohort: readonly CohortCandidateInput[] | null;
  ranked: RankedCohortValue | null;
};

type CandidateTabGroups = {
  /** Ranked, or submitted while the cohort is too small to rank, or every send when nothing ranks. */
  submitted: RoleGridCandidate[];
  /** Sent and not yet submitted, or submitted with evals still running. */
  inProgress: RoleGridCandidate[];
  /** Submitted with no eval result to rank on. */
  notRanked: RoleGridCandidate[];
  notSent: RoleGridCandidate[];
};

type DescribeSendBlockerInput = {
  roleAssessmentStatus: RoleAssessmentStatus;
  roleStatus: RoleStatus;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A cohort too small to rank keeps every submission under Submitted; an
// assessment that isn't ranked, or has no submissions yet, keeps every send there.
/** The visible candidates split into the Candidates tabs. */
function groupCandidatesByTab({
  sent,
  notSent,
  cohort,
  ranked,
}: GroupCandidatesByTabInput): CandidateTabGroups {
  if (cohort === null || ranked === null || cohort.length === 0) {
    return { submitted: sent, inProgress: [], notRanked: [], notSent };
  }

  const submittedIds = new Set(cohort.map((entry) => entry.roleCandidateId));
  const reasonById = new Map(
    ranked.unranked.map((entry) => [entry.roleCandidateId, entry.reason]),
  );
  const notSubmitted = sent.filter(
    (entry) => !submittedIds.has(entry.roleCandidateId),
  );

  if (!ranked.isRanked) {
    return {
      submitted: sent.filter((entry) =>
        submittedIds.has(entry.roleCandidateId),
      ),
      inProgress: notSubmitted,
      notRanked: [],
      notSent,
    };
  }
  const rankedIds = new Set(
    ranked.candidates.map((entry) => entry.roleCandidateId),
  );
  return {
    submitted: sent.filter((entry) => rankedIds.has(entry.roleCandidateId)),
    inProgress: [
      ...notSubmitted,
      ...sent.filter(
        (entry) =>
          reasonById.get(entry.roleCandidateId) ===
          CohortUnrankedReason.EvalsRunning,
      ),
    ],
    notRanked: sent.filter(
      (entry) =>
        reasonById.get(entry.roleCandidateId) ===
        CohortUnrankedReason.NoEvalResult,
    ),
    notSent,
  };
}

/** Why the not-sent candidates have no Send, or null when they can be sent it. */
function describeSendBlocker({
  roleAssessmentStatus,
  roleStatus,
}: DescribeSendBlockerInput): string | null {
  if (roleAssessmentStatus === RoleAssessmentStatus.Draft) {
    return "Publish this assessment to send it.";
  }
  if (roleAssessmentStatus === RoleAssessmentStatus.Archived) {
    return "This assessment is archived, so it takes no new sends.";
  }
  if (roleStatus !== RoleStatus.Open) {
    return "This role is closed, so it takes no new sends.";
  }
  return null;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateTabPanel({
  count,
  emptyMessage,
  notice,
  children,
}: CandidateTabPanelProps) {
  return (
    <section className="flex flex-col gap-3">
      {notice === null ? null : (
        <p className="text-muted-foreground text-xs">{notice}</p>
      )}
      {count === 0 ? (
        <p className="border-border text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
          {emptyMessage}
        </p>
      ) : (
        children
      )}
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The filter and tab are held in state alone: the page reads no search params,
// so it stays a plain link and a refresh starts unfiltered. Ranks are taken over
// the whole cohort before the filter, so filtering hides rows without renumbering.
/** One role assessment's candidates in tabs: submissions ranked beside the selected one's evidence, then those in progress, unranked and not sent. */
export function RoleAssessmentCandidateList({
  organizationId,
  orgSlug,
  roleName,
  roleStatus,
  roleAssessment,
  candidates: serverCandidates,
  cohort,
  searchHref,
  canManage,
}: RoleAssessmentCandidateListProps) {
  const { candidates, pendingRoleCandidateIds, setStatus } =
    useRoleCandidateDecisions({ organizationId, candidates: serverCandidates });
  const { state: preset, commit: commitPreset } = useOptimisticAction(
    roleAssessment.settings.rankingWeightPreset,
  );
  const [query, setQuery] = useState("");
  const [pickedTab, setPickedTab] = useState<RoleAssessmentCandidateTab | null>(
    null,
  );
  const ranked = useMemo(
    () =>
      cohort === null
        ? null
        : rankRoleAssessmentCohort({ candidates: cohort, preset }),
    [cohort, preset],
  );
  const inputsById = useMemo(
    () =>
      new Map((cohort ?? []).map((entry) => [entry.roleCandidateId, entry])),
    [cohort],
  );

  const filter = parseFilterQuery({
    query,
    qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    ROLE_CANDIDATE_FILTER_KEYS.some(
      (key) => (filter.qualifiers[key] ?? []).length > 0,
    );
  const visibleCandidates = filterRoleCandidates({ candidates, filter });
  const { sent, notSent } = splitRoleCandidatesBySent({
    candidates: visibleCandidates,
    roleAssessmentId: roleAssessment.id,
  });
  const groups = groupCandidatesByTab({ sent, notSent, cohort, ranked });
  const isCohortShown = cohort !== null && cohort.length > 0;
  const isOpen = roleStatus === RoleStatus.Open;
  const cardProps = {
    organizationId,
    orgSlug,
    roleName,
    roleAssessment,
    roleAssessments: [roleAssessment],
    canSend: canManage && isOpen,
    pendingRoleCandidateIds,
    onSetStatus: setStatus,
  };

  const tabs: SegmentedControlOption<RoleAssessmentCandidateTab>[] = [
    {
      value: RoleAssessmentCandidateTab.Submitted,
      label: !isCohortShown
        ? "Sent"
        : ranked?.isRanked
          ? "Ranked"
          : "Submitted",
      count: groups.submitted.length,
    },
    ...(isCohortShown
      ? [
          {
            value: RoleAssessmentCandidateTab.InProgress,
            label: "In progress",
            count: groups.inProgress.length,
          },
        ]
      : []),
    ...(groups.notRanked.length === 0
      ? []
      : [
          {
            value: RoleAssessmentCandidateTab.NotRanked,
            label: "Not ranked",
            count: groups.notRanked.length,
          },
        ]),
    {
      value: RoleAssessmentCandidateTab.NotSent,
      label: "Not sent",
      count: groups.notSent.length,
    },
  ];
  // Until the viewer picks one, open on the first tab with anyone in it.
  const activeTab =
    tabs.find((tab) => tab.value === pickedTab)?.value ??
    tabs.find((tab) => (tab.count ?? 0) > 0)?.value ??
    RoleAssessmentCandidateTab.Submitted;

  function handlePresetChange(nextPreset: RankingWeightPreset) {
    commitPreset({
      apply: () => nextPreset,
      action: () =>
        setWorkspaceRoleAssessmentRankingPreset({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          rankingWeightPreset: nextPreset,
        }),
    });
  }

  if (candidates.length === 0) {
    return (
      <EmptyState
        icon={UsersThree}
        title="No candidates on this role yet"
        description={
          isOpen
            ? "Add people to the role from search, then send them this assessment here."
            : "This role is closed, so it takes no new candidates."
        }
        action={
          isOpen ? (
            <PrimaryCtaButton asChild size="sm" className="cursor-pointer">
              <Link href={searchHref}>
                <MagnifyingGlass aria-hidden />
                Find candidates
              </Link>
            </PrimaryCtaButton>
          ) : undefined
        }
        placement={EmptyStatePlacement.Standalone}
      />
    );
  }

  const tabPanels: Record<RoleAssessmentCandidateTab, ReactNode> = {
    [RoleAssessmentCandidateTab.Submitted]:
      ranked?.isRanked && cohort !== null ? (
        <RankedCohort
          orgSlug={orgSlug}
          cohort={ranked}
          inputsById={inputsById}
          submittedCount={cohort.length}
          preset={preset}
          canChangePreset={
            canManage && roleAssessment.status !== RoleAssessmentStatus.Archived
          }
          onPresetChange={handlePresetChange}
          visibleCandidatesById={
            new Map(sent.map((entry) => [entry.roleCandidateId, entry]))
          }
          pendingRoleCandidateIds={pendingRoleCandidateIds}
          onSetStatus={setStatus}
        />
      ) : (
        <CandidateTabPanel
          count={groups.submitted.length}
          emptyMessage={
            isCohortShown
              ? "No submissions match these filters."
              : "Nobody has been sent this assessment yet."
          }
          notice={
            isCohortShown && ranked !== null && !ranked.isRanked
              ? `Not ranked yet: ranking starts once ${RANKING_MIN_COHORT} submitted candidates have results (${ranked.scoredCount} so far).`
              : null
          }
        >
          <RoleCandidateCards {...cardProps} candidates={groups.submitted} />
        </CandidateTabPanel>
      ),
    [RoleAssessmentCandidateTab.InProgress]: (
      <CandidateTabPanel
        count={groups.inProgress.length}
        emptyMessage="Nobody is part-way through this assessment."
        notice={null}
      >
        <RoleCandidateCards {...cardProps} candidates={groups.inProgress} />
      </CandidateTabPanel>
    ),
    [RoleAssessmentCandidateTab.NotRanked]: (
      <CandidateTabPanel
        count={groups.notRanked.length}
        emptyMessage="Every submission has a result to rank on."
        notice="Submitted, but no eval produced a result to rank on."
      >
        <RoleCandidateCards {...cardProps} candidates={groups.notRanked} />
      </CandidateTabPanel>
    ),
    [RoleAssessmentCandidateTab.NotSent]: (
      <CandidateTabPanel
        count={groups.notSent.length}
        emptyMessage="Everyone on the role has been sent this assessment."
        notice={
          canManage
            ? describeSendBlocker({
                roleAssessmentStatus: roleAssessment.status,
                roleStatus,
              })
            : null
        }
      >
        <RoleCandidateCards {...cardProps} candidates={groups.notSent} />
      </CandidateTabPanel>
    ),
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="Candidates shown"
          options={tabs}
          value={activeTab}
          onValueChange={setPickedTab}
        />
        <div className="w-full md:max-w-sm">
          <FilterBar
            query={query}
            onQueryChange={setQuery}
            placeholder="Filter candidates, e.g. lang=go"
            qualifierKeys={ROLE_CANDIDATE_FILTER_KEYS}
          />
        </div>
      </div>

      {hasFilters && visibleCandidates.length === 0 ? (
        <EmptyState
          icon={FunnelSimple}
          title="No candidates match these filters"
          description="Remove a qualifier or clear the filter box to see everyone again."
          action={
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => setQuery("")}
            >
              Clear filters
            </Button>
          }
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        tabPanels[activeTab]
      )}
    </div>
  );
}
