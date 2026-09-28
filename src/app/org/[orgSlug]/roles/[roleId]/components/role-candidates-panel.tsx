"use client";

import {
  ClipboardText,
  FunnelSimple,
  GearSix,
  MagnifyingGlass,
  Plus,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { setWorkspaceRoleCandidateStatus } from "@/app/org/[orgSlug]/actions";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { RoleAssessmentCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-cards";
import { RoleAssessmentHeader } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-header";
import { RoleAssessmentSettingsDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-settings-dialog";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleStatus } from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { buildRoleCandidatesSearchParams } from "@/lib/helpers/roles/build-role-candidates-search-params";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
  RoleCandidatesUrlState,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidatesPanelProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  roleName: string;
  roleStatus: RoleStatus;
  roleAssessments: RoleAssessmentSummary[];
  candidates: RoleGridCandidate[];
  initialUrlState: RoleCandidatesUrlState;
  searchHref: string;
  /** Whether the viewer can add assessments, change their settings and send them. */
  canManage: boolean;
};

type NoAssessmentsNoticeProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  canManage: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NoAssessmentsNotice({
  organizationId,
  orgSlug,
  roleId,
  canManage,
}: NoAssessmentsNoticeProps) {
  return (
    <EmptyState
      icon={ClipboardText}
      title="No assessments on this role yet"
      description={
        canManage
          ? "Add an assessment and write it to start sending."
          : "A manager adds the assessments this role's candidates are sent."
      }
      action={
        canManage ? (
          <AddRoleAssessmentDialog
            organizationId={organizationId}
            orgSlug={orgSlug}
            roleId={roleId}
            trigger={
              <PrimaryCtaButton size="sm" className="cursor-pointer">
                <Plus aria-hidden />
                Add assessment
              </PrimaryCtaButton>
            }
          />
        ) : undefined
      }
      placement={EmptyStatePlacement.Standalone}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A decision is applied on screen first and rolled back on failure: it is almost
// always accepted, and waiting for a round trip to redraw the row reads as a stall.
/** A role's assessment cards, or one picked assessment's candidates with browser-side filters in their own view. */
export function RoleCandidatesPanel({
  organizationId,
  orgSlug,
  roleId,
  roleName,
  roleStatus,
  roleAssessments,
  candidates: serverCandidates,
  initialUrlState,
  searchHref,
  canManage,
}: RoleCandidatesPanelProps) {
  const pathname = usePathname();
  const { state: candidates, commit } = useOptimisticAction(serverCandidates);
  const [urlState, setUrlState] = useState(initialUrlState);

  const filter = parseFilterQuery({
    query: urlState.query,
    qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    ROLE_CANDIDATE_FILTER_KEYS.some((key) => (filter.qualifiers[key] ?? []).length > 0);
  const visibleCandidates = filterRoleCandidates({ candidates, filter });
  // A row whose decision on screen differs from the server's is still being confirmed.
  const serverStatuses = new Map(serverCandidates.map((entry) => [entry.roleCandidateId, entry.status]));
  const pendingRoleCandidateIds = new Set(
    candidates
      .filter((entry) => entry.status !== serverStatuses.get(entry.roleCandidateId))
      .map((entry) => entry.roleCandidateId),
  );
  const isOpen = roleStatus === RoleStatus.Open;
  // A stale or foreign ?assessment= selects nothing, which leaves the cards to pick from.
  const selectedAssessment =
    roleAssessments.find((entry) => entry.id === urlState.roleAssessmentId) ?? null;

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the role on every keystroke.
  function updateUrlState(nextUrlState: RoleCandidatesUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildRoleCandidatesSearchParams(nextUrlState);
    window.history.replaceState(null, "", nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  function handleSetStatus(roleCandidateId: string, status: RoleCandidateStatus) {
    commit({
      apply: (current) =>
        current.map((entry) =>
          entry.roleCandidateId === roleCandidateId ? { ...entry, status, updatedAt: new Date() } : entry,
        ),
      action: () => setWorkspaceRoleCandidateStatus({ organizationId, roleCandidateId, status }),
    });
  }

  function renderCandidateList() {
    if (candidates.length === 0) {
      return (
        <EmptyState
          icon={UsersThree}
          title="No candidates yet"
          description={
            isOpen
              ? "Send people an assessment from search and they land here."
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

    if (hasFilters && visibleCandidates.length === 0) {
      return (
        <EmptyState
          icon={FunnelSimple}
          title="No candidates match these filters"
          description="Remove a qualifier or clear the filter box to see everyone again."
          action={
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => updateUrlState({ ...urlState, query: "" })}
            >
              Clear filters
            </Button>
          }
          placement={EmptyStatePlacement.Standalone}
        />
      );
    }

    return (
      <RoleCandidateCards
        organizationId={organizationId}
        orgSlug={orgSlug}
        roleName={roleName}
        roleAssessment={selectedAssessment}
        candidates={visibleCandidates}
        canSend={canManage && isOpen}
        pendingRoleCandidateIds={pendingRoleCandidateIds}
        onSetStatus={handleSetStatus}
      />
    );
  }

  function renderCandidates() {
    return (
      <>
        <FilterBar
          query={urlState.query}
          onQueryChange={(query) => updateUrlState({ ...urlState, query })}
          placeholder="Filter candidates, e.g. lang=go"
          qualifierKeys={ROLE_CANDIDATE_FILTER_KEYS}
        />

        {renderCandidateList()}
      </>
    );
  }

  // Each view is keyed so switching remounts it, which replays the fade-in.
  if (selectedAssessment !== null) {
    return (
      <div
        key={selectedAssessment.id}
        className="animate-in fade-in-0 flex flex-col gap-4 duration-300"
      >
        <RoleAssessmentHeader
          orgSlug={orgSlug}
          roleAssessment={selectedAssessment}
          progress={countRoleAssessmentProgress({
            candidates,
            roleAssessmentId: selectedAssessment.id,
          })}
          onBack={() => updateUrlState({ ...urlState, roleAssessmentId: null })}
          settingsAction={
            !canManage || selectedAssessment.status === RoleAssessmentStatus.Archived ? null : (
              <RoleAssessmentSettingsDialog
                organizationId={organizationId}
                roleAssessment={selectedAssessment}
                trigger={
                  <Button variant="outline" size="sm" className="cursor-pointer">
                    <GearSix aria-hidden />
                    Settings
                  </Button>
                }
              />
            )
          }
        />
        {renderCandidates()}
      </div>
    );
  }

  // A role with no assessments has no cards to pick, so its candidates show straight away.
  return (
    <div key="assessments" className="animate-in fade-in-0 flex flex-col gap-4 duration-300">
      {roleAssessments.length === 0 ? (
        <>
          <NoAssessmentsNotice
            organizationId={organizationId}
            orgSlug={orgSlug}
            roleId={roleId}
            canManage={canManage}
          />
          {renderCandidates()}
        </>
      ) : (
        <RoleAssessmentCards
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          roleAssessments={roleAssessments}
          candidates={candidates}
          onSelectRoleAssessment={(roleAssessmentId) =>
            updateUrlState({ ...urlState, roleAssessmentId })
          }
          canManage={canManage}
        />
      )}
    </div>
  );
}
