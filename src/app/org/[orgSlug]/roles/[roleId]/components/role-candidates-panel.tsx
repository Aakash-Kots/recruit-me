"use client";

import {
  ClipboardText,
  FunnelSimple,
  Gear,
  MagnifyingGlass,
  Plus,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { setWorkspaceRoleCandidateStatus } from "@/app/org/[orgSlug]/actions";
import { RoleAssessmentCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-cards";
import { RoleAssessmentHeader } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-header";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleAssessmentSettingsOrigin, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleCandidatesSearchParam, RoleStatus } from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { buildRoleCandidatesSearchParams } from "@/lib/helpers/roles/build-role-candidates-search-params";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import {
  buildOrgNewRoleAssessmentRoute,
  buildOrgRoleAssessmentSettingsRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
  RoleCandidatesUrlState,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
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
  /** The role's own header, shown until an assessment is picked and takes its place. */
  roleHeader: ReactNode;
};

type NoAssessmentsNoticeProps = {
  orgSlug: string;
  roleId: string;
  canManage: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Short, eased-out and lifted a few pixels, so swapping views reads as a cut
// rather than a dissolve.
const VIEW_ENTER_CLASSES =
  "animate-in fade-in-0 slide-in-from-bottom-1 flex flex-col gap-6 duration-200 ease-out motion-reduce:animate-none";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NoAssessmentsNotice({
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
          <PrimaryCtaButton asChild size="sm" className="cursor-pointer">
            <Link href={buildOrgNewRoleAssessmentRoute({ slug: orgSlug, roleId })}>
              <Plus aria-hidden />
              Add assessment
            </Link>
          </PrimaryCtaButton>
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
  roleHeader,
}: RoleCandidatesPanelProps) {
  const pathname = usePathname();
  const { state: candidates, commit } = useOptimisticAction(serverCandidates);
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(initialUrlState.query);
  // The assessment is read from the live URL rather than held in state, so a
  // link to the bare role URL, like the breadcrumb, closes it as Back does.
  const assessmentParam = searchParams.get(RoleCandidatesSearchParam.Assessment);
  const urlState: RoleCandidatesUrlState = {
    query,
    roleAssessmentId: assessmentParam === null || assessmentParam === "" ? null : assessmentParam,
  };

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
  // Inside an assessment the role becomes a link back to its cards.
  const breadcrumbs: BreadcrumbItem[] = [
    { label: "Roles", href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }) },
    {
      label: roleName,
      href: selectedAssessment === null ? null : buildOrgRoleRoute({ slug: orgSlug, roleId }),
    },
    ...(selectedAssessment === null ? [] : [{ label: selectedAssessment.title, href: null }]),
  ];

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the role on every keystroke.
  function updateUrlState(nextUrlState: RoleCandidatesUrlState) {
    setQuery(nextUrlState.query);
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

  // Each view is keyed so switching remounts it, which replays the fade-in; the
  // header sits inside the view so title and list swap as one.
  if (selectedAssessment !== null) {
    return (
      <div key={selectedAssessment.id} className={VIEW_ENTER_CLASSES}>
        <BreadcrumbTrailSetter items={breadcrumbs} />
        <RoleAssessmentHeader
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleName={roleName}
          roleAssessment={selectedAssessment}
          progress={countRoleAssessmentProgress({
            candidates,
            roleAssessmentId: selectedAssessment.id,
          })}
          onBack={() => updateUrlState({ ...urlState, roleAssessmentId: null })}
          canPublish={canManage}
          settingsAction={
            !canManage || selectedAssessment.status === RoleAssessmentStatus.Archived ? null : (
              <GlassIconButton
                variant={GlassIconButtonVariant.Secondary}
                label="Settings"
                href={buildOrgRoleAssessmentSettingsRoute({
                  slug: orgSlug,
                  roleId,
                  roleAssessmentId: selectedAssessment.id,
                  from: RoleAssessmentSettingsOrigin.Role,
                })}
              >
                <Gear aria-hidden />
              </GlassIconButton>
            )
          }
        />
        <div className="flex flex-col gap-4">{renderCandidates()}</div>
      </div>
    );
  }

  // A role with no assessments has no cards to pick, so its candidates show straight away.
  return (
    <div key="assessments" className={VIEW_ENTER_CLASSES}>
      <BreadcrumbTrailSetter items={breadcrumbs} />
      {roleHeader}
      <div className="flex flex-col gap-4">
        {roleAssessments.length === 0 ? (
          <>
            <NoAssessmentsNotice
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
    </div>
  );
}
