"use client";

import {
  ClipboardText,
  FunnelSimple,
  GearSix,
  MagnifyingGlass,
  Plus,
  UsersThree,
  Warning,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { RoleAssessmentCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-cards";
import { RoleAssessmentHeader } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-header";
import { RoleAssessmentSettingsDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-settings-dialog";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { LeadStatus } from "@/lib/enums/leads";
import { RoleStatus } from "@/lib/enums/roles";
import { StatusTone } from "@/lib/enums/status";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { buildRoleLeadsSearchParams } from "@/lib/helpers/roles/build-role-leads-search-params";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import type { ActionResult } from "@/lib/types/api";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
  RoleLeadsUrlState,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleLeadsProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  roleName: string;
  roleStatus: RoleStatus;
  roleAssessments: RoleAssessmentSummary[];
  candidates: RoleGridCandidate[];
  initialUrlState: RoleLeadsUrlState;
  searchHref: string;
  /** Briefs a manager could add to the role; null for anyone who cannot add or send. */
  availableBriefs: AssessmentBriefSummary[] | null;
};

type NoAssessmentsNoticeProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  availableBriefs: AssessmentBriefSummary[] | null;
};

type CommitLeadChangeInput = {
  leadId: string;
  nextCandidates: RoleGridCandidate[];
  runAction: () => Promise<ActionResult<unknown>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LEAD_CHANGE_UNREACHABLE_MESSAGE =
  "The change did not reach the server. Check your connection and try again.";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NoAssessmentsNotice({
  organizationId,
  orgSlug,
  roleId,
  availableBriefs,
}: NoAssessmentsNoticeProps) {
  return (
    <EmptyState
      icon={ClipboardText}
      title="No assessments on this role yet"
      description={
        availableBriefs === null
          ? "A manager adds the assessments this role's candidates are sent."
          : "Add a brief from your library or write a new one to start sending."
      }
      action={
        availableBriefs === null ? undefined : (
          <AddRoleAssessmentDialog
            organizationId={organizationId}
            orgSlug={orgSlug}
            roleId={roleId}
            availableBriefs={availableBriefs}
            trigger={
              <Button size="sm" className="cursor-pointer">
                <Plus aria-hidden />
                Add assessment
              </Button>
            }
          />
        )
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
// A refresh (after a send or a decision) replaces the rows with the server's.
/** A role's assessment cards, or one picked assessment's candidates with browser-side filters in their own view. */
export function RoleLeads({
  organizationId,
  orgSlug,
  roleId,
  roleName,
  roleStatus,
  roleAssessments,
  candidates: initialCandidates,
  initialUrlState,
  searchHref,
  availableBriefs,
}: RoleLeadsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [candidates, setCandidates] = useState(initialCandidates);
  const [serverCandidates, setServerCandidates] = useState(initialCandidates);
  if (serverCandidates !== initialCandidates) {
    setServerCandidates(initialCandidates);
    setCandidates(initialCandidates);
  }
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [urlState, setUrlState] = useState(initialUrlState);

  const filter = parseFilterQuery({
    query: urlState.query,
    qualifierKeys: ROLE_LEAD_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    ROLE_LEAD_FILTER_KEYS.some((key) => (filter.qualifiers[key] ?? []).length > 0);
  const visibleCandidates = filterRoleCandidates({ candidates, filter });
  const isOpen = roleStatus === RoleStatus.Open;
  // A stale or foreign ?brief= selects nothing, which leaves the cards to pick from.
  const selectedAssessment =
    roleAssessments.find((entry) => entry.brief.id === urlState.briefId) ?? null;

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the role on every keystroke.
  function updateUrlState(nextUrlState: RoleLeadsUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildRoleLeadsSearchParams(nextUrlState);
    window.history.replaceState(null, "", nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  // A rejected action (a dropped connection) rolls back like a refused one, so
  // the screen never keeps a change the server never saw.
  async function commitLeadChange({ leadId, nextCandidates, runAction }: CommitLeadChangeInput) {
    const previousCandidates = candidates;
    setCandidates(nextCandidates);
    setBusyLeadId(leadId);
    setErrorMessage(null);

    try {
      const result = await runAction();
      if (!result.ok) {
        setCandidates(previousCandidates);
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setCandidates(previousCandidates);
      setErrorMessage(LEAD_CHANGE_UNREACHABLE_MESSAGE);
    } finally {
      setBusyLeadId(null);
    }
  }

  async function handleSetStatus(leadId: string, status: LeadStatus) {
    await commitLeadChange({
      leadId,
      nextCandidates: candidates.map((entry) =>
        entry.leadId === leadId ? { ...entry, status, updatedAt: new Date() } : entry,
      ),
      runAction: () => setWorkspaceLeadStatus({ organizationId, leadId, status }),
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
              <Button asChild size="sm" className="cursor-pointer">
                <Link href={searchHref}>
                  <MagnifyingGlass aria-hidden />
                  Find candidates
                </Link>
              </Button>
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
        canSend={availableBriefs !== null && isOpen}
        busyLeadId={busyLeadId}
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
          qualifierKeys={ROLE_LEAD_FILTER_KEYS}
        />

        {errorMessage === null ? null : (
          <AlertBanner
            tone={StatusTone.Red}
            icon={Warning}
            onDismiss={() => setErrorMessage(null)}
          >
            {errorMessage}
          </AlertBanner>
        )}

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
          onBack={() => updateUrlState({ ...urlState, briefId: null })}
          settingsAction={
            availableBriefs === null || selectedAssessment.archivedAt !== null ? null : (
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
            availableBriefs={availableBriefs}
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
          onSelectBrief={(briefId) => updateUrlState({ ...urlState, briefId })}
          availableBriefs={availableBriefs}
        />
      )}
    </div>
  );
}
