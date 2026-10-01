"use client";

import {
  ClipboardText,
  FunnelSimple,
  MagnifyingGlass,
  Plus,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { RoleAssessmentCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-cards";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { useRoleCandidateDecisions } from "@/hooks/use-role-candidate-decisions";
import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus, RoleTab } from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { buildRoleCandidatesSearchParams } from "@/lib/helpers/roles/build-role-candidates-search-params";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import {
  buildOrgNewRoleAssessmentRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
  RoleCandidatesUrlState,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shadcn-components/tabs";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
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
  /** The role's own header, above the tabs. */
  roleHeader: ReactNode;
};

type RoleTabTriggerProps = {
  tab: RoleTab;
  label: string;
  count: number;
};

type NoAssessmentsNoticeProps = {
  orgSlug: string;
  roleId: string;
  canManage: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Styled to match SectionTabs, the route-based strip other pages use.
function RoleTabTrigger({ tab, label, count }: RoleTabTriggerProps) {
  return (
    <TabsTrigger
      value={tab}
      className="data-[state=active]:after:bg-primary flex-none cursor-pointer rounded-none px-3 pt-1 pb-2.5 group-data-[orientation=horizontal]/tabs:after:-bottom-px data-[state=active]:font-semibold"
    >
      {label}
      <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
        {count}
      </span>
    </TabsTrigger>
  );
}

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
            <Link
              href={buildOrgNewRoleAssessmentRoute({ slug: orgSlug, roleId })}
            >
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

/** A role's assessment cards, and its candidates with browser-side filters, as two tabs. */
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
  const { candidates, pendingRoleCandidateIds, setStatus } =
    useRoleCandidateDecisions({ organizationId, candidates: serverCandidates });
  const [query, setQuery] = useState(initialUrlState.query);
  const [roleTab, setRoleTab] = useState(RoleTab.Assessments);
  const urlState: RoleCandidatesUrlState = { query };

  const filter = parseFilterQuery({
    query: urlState.query,
    qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    ROLE_CANDIDATE_FILTER_KEYS.some(
      (key) => (filter.qualifiers[key] ?? []).length > 0,
    );
  const visibleCandidates = filterRoleCandidates({ candidates, filter });
  const isOpen = roleStatus === RoleStatus.Open;
  const breadcrumbs: BreadcrumbItem[] = [
    {
      label: "Roles",
      href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
    },
    { label: roleName, href: null },
  ];

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the role on every keystroke.
  function updateUrlState(nextUrlState: RoleCandidatesUrlState) {
    setQuery(nextUrlState.query);
    const nextSearch = buildRoleCandidatesSearchParams(nextUrlState);
    window.history.replaceState(
      null,
      "",
      nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`,
    );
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
        roleAssessment={null}
        roleAssessments={roleAssessments}
        candidates={visibleCandidates}
        canSend={canManage && isOpen}
        pendingRoleCandidateIds={pendingRoleCandidateIds}
        onSetStatus={setStatus}
      />
    );
  }

  // Each tab can be reached whatever the role holds: the candidates tab shows
  // every role candidate with their status on whichever assessments they were sent.
  return (
    <div className="flex flex-col gap-6">
      <BreadcrumbTrailSetter items={breadcrumbs} />
      {roleHeader}
      <Tabs
        value={roleTab}
        onValueChange={(value) =>
          setRoleTab(
            Object.values(RoleTab).find((tab) => tab === value) ??
              RoleTab.Assessments,
          )
        }
        className="w-full gap-4"
      >
        <TabsList
          variant="line"
          className="border-border h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b p-0"
        >
          <RoleTabTrigger
            tab={RoleTab.Assessments}
            label="Assessments"
            count={roleAssessments.length}
          />
          <RoleTabTrigger
            tab={RoleTab.Candidates}
            label="Candidates"
            count={candidates.length}
          />
        </TabsList>

        <TabsContent value={RoleTab.Assessments}>
          {roleAssessments.length === 0 ? (
            <NoAssessmentsNotice
              orgSlug={orgSlug}
              roleId={roleId}
              canManage={canManage}
            />
          ) : (
            <RoleAssessmentCards
              organizationId={organizationId}
              orgSlug={orgSlug}
              roleId={roleId}
              roleAssessments={roleAssessments}
              candidates={candidates}
              canManage={canManage}
            />
          )}
        </TabsContent>
        <TabsContent value={RoleTab.Candidates} className="flex flex-col gap-4">
          <FilterBar
            query={urlState.query}
            onQueryChange={(query) => updateUrlState({ ...urlState, query })}
            placeholder="Filter candidates, e.g. lang=go"
            qualifierKeys={ROLE_CANDIDATE_FILTER_KEYS}
          />
          {renderCandidateList()}
        </TabsContent>
      </Tabs>
    </div>
  );
}
