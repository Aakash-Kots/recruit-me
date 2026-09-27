"use client";

import {
  ArrowUUpLeft,
  CaretDown,
  CheckCircle,
  Circle,
  ClipboardText,
  FunnelSimple,
  type Icon,
  MagnifyingGlass,
  Plus,
  Tray,
  UsersThree,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { RoleBriefCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-brief-cards";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import {
  ROLE_CANDIDATES_TAB_LABELS,
  ROLE_CANDIDATES_TAB_STATUSES,
  ROLE_LEAD_FILTER_KEYS,
  ROLE_LEAD_SORT_LABELS,
} from "@/lib/constants/roles";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { LeadStatus } from "@/lib/enums/leads";
import { ListBoxTabKind } from "@/lib/enums/list-box";
import {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleStatus,
} from "@/lib/enums/roles";
import { StatusTone } from "@/lib/enums/status";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import { toggleFilterQueryValue } from "@/lib/helpers/common/toggle-filter-query-value";
import { buildRoleLeadsSearchParams } from "@/lib/helpers/roles/build-role-leads-search-params";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import type { ActionResult } from "@/lib/types/api";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { FilterValueMenuProps } from "@/lib/types/filter-query";
import type { ListBoxTabItem } from "@/lib/types/list-box";
import type {
  RoleBriefColumn,
  RoleGridCandidate,
  RoleLeadsUrlState,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { FilterValueMenu } from "@/shared-components/filter-value-menu";
import { ListBoxTabs } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleLeadsProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  roleName: string;
  roleStatus: RoleStatus;
  briefs: RoleBriefColumn[];
  candidates: RoleGridCandidate[];
  initialUrlState: RoleLeadsUrlState;
  searchHref: string;
  /** Briefs a manager could add to the role; null for anyone who cannot add or send. */
  availableBriefs: AssessmentBriefSummary[] | null;
};

type SortMenuProps = {
  sort: RoleLeadSort;
  onSortChange: (sort: RoleLeadSort) => void;
};

type RoleCandidatesToolbarProps = {
  tabs: ListBoxTabItem[];
  languageMenu: FilterValueMenuProps;
  sortMenu: SortMenuProps;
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

const ROLE_CANDIDATES_TAB_ICONS: Record<RoleCandidatesTab, Icon> = {
  [RoleCandidatesTab.Active]: Circle,
  [RoleCandidatesTab.Hired]: CheckCircle,
  [RoleCandidatesTab.Rejected]: XCircle,
  [RoleCandidatesTab.Withdrawn]: ArrowUUpLeft,
  [RoleCandidatesTab.All]: Tray,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The candidates one decision tab shows. */
function selectTabCandidates(
  candidates: RoleGridCandidate[],
  tab: RoleCandidatesTab,
): RoleGridCandidate[] {
  const status = ROLE_CANDIDATES_TAB_STATUSES[tab];
  return status === null
    ? candidates
    : candidates.filter((entry) => entry.status === status);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SortMenu({ sort, onSortChange }: SortMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="cursor-pointer">
          Sort: {ROLE_LEAD_SORT_LABELS[sort].toLowerCase()}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={sort}
          onValueChange={(value) => {
            const nextSort = Object.values(RoleLeadSort).find((entry) => entry === value);
            if (nextSort !== undefined) onSortChange(nextSort);
          }}
        >
          {Object.values(RoleLeadSort).map((option) => (
            <DropdownMenuRadioItem key={option} value={option} className="cursor-pointer">
              {ROLE_LEAD_SORT_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RoleCandidatesToolbar({ tabs, languageMenu, sortMenu }: RoleCandidatesToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <ListBoxTabs items={tabs} />
      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <FilterValueMenu {...languageMenu} />
        <SortMenu {...sortMenu} />
      </div>
    </div>
  );
}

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
/** A role's assessments above its candidates, under decision tabs with browser-side filters and sort. */
export function RoleLeads({
  organizationId,
  orgSlug,
  roleId,
  roleName,
  roleStatus,
  briefs,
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
  const filteredCandidates = filterRoleCandidates({
    candidates,
    filter,
    sort: urlState.sort,
  });
  const visibleCandidates = selectTabCandidates(filteredCandidates, urlState.tab);
  const tabCandidateCount = selectTabCandidates(candidates, urlState.tab).length;
  const languageOptions = [
    ...new Set(candidates.flatMap((entry) => entry.languages)),
  ].sort((left, right) => left.localeCompare(right));
  const isOpen = roleStatus === RoleStatus.Open;
  // A stale or foreign ?brief= falls back to the first card rather than showing nothing.
  const selectedColumn =
    briefs.find((column) => column.brief.id === urlState.briefId) ?? briefs[0] ?? null;

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the role on every keystroke.
  function updateUrlState(nextUrlState: RoleLeadsUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildRoleLeadsSearchParams(nextUrlState);
    window.history.replaceState(null, "", nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  function toggleQualifier(key: RoleLeadFilterKey, value: string) {
    updateUrlState({
      ...urlState,
      query: toggleFilterQueryValue({
        query: urlState.query,
        qualifierKeys: ROLE_LEAD_FILTER_KEYS,
        key,
        value,
      }),
    });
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

  function renderBody() {
    if (tabCandidateCount === 0) {
      return urlState.tab === RoleCandidatesTab.Active ||
        urlState.tab === RoleCandidatesTab.All ? (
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
      ) : (
        <EmptyState
          icon={UsersThree}
          title={`Nobody ${ROLE_CANDIDATES_TAB_LABELS[urlState.tab].toLowerCase()}`}
          description="Candidates marked this way from their card or lead page show up here."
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
        column={selectedColumn}
        candidates={visibleCandidates}
        canSend={availableBriefs !== null && isOpen}
        busyLeadId={busyLeadId}
        onSetStatus={handleSetStatus}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {selectedColumn === null ? (
        <NoAssessmentsNotice
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          availableBriefs={availableBriefs}
        />
      ) : (
        <RoleBriefCards
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          briefs={briefs}
          candidates={candidates}
          selectedBriefId={selectedColumn.brief.id}
          onSelectBrief={(briefId) => updateUrlState({ ...urlState, briefId })}
          availableBriefs={availableBriefs}
        />
      )}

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

      <div className="flex flex-col gap-3">
        <RoleCandidatesToolbar
          tabs={Object.values(RoleCandidatesTab).map((tab) => ({
            kind: ListBoxTabKind.Button,
            label: ROLE_CANDIDATES_TAB_LABELS[tab],
            count: selectTabCandidates(filteredCandidates, tab).length,
            onSelect: () => updateUrlState({ ...urlState, tab }),
            isActive: tab === urlState.tab,
            icon: ROLE_CANDIDATES_TAB_ICONS[tab],
          }))}
          languageMenu={{
            label: "Language",
            emptyLabel: "No languages on these candidates",
            options: languageOptions,
            selectedTokens: (filter.qualifiers[RoleLeadFilterKey.Lang] ?? []).map(toFilterToken),
            onToggle: (option) => toggleQualifier(RoleLeadFilterKey.Lang, option),
          }}
          sortMenu={{
            sort: urlState.sort,
            onSortChange: (sort) => updateUrlState({ ...urlState, sort }),
          }}
        />
        {renderBody()}
      </div>
    </div>
  );
}
