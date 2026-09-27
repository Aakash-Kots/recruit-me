"use client";

import {
  ArrowUUpLeft,
  CaretDown,
  CheckCircle,
  Circle,
  FunnelSimple,
  type Icon,
  MagnifyingGlass,
  Tray,
  UsersThree,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceLeadStatus } from "@/app/org/[orgSlug]/actions";
import { RoleLeadList } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-lead-list";
import {
  ROLE_CANDIDATES_TAB_LABELS,
  ROLE_CANDIDATES_TAB_STATUSES,
  ROLE_LEAD_FILTER_KEYS,
  ROLE_LEAD_SORT_LABELS,
} from "@/lib/constants/roles";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { LeadStatus } from "@/lib/enums/leads";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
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
import type { FilterValueMenuProps } from "@/lib/types/filter-query";
import type { ListBoxTabItem } from "@/lib/types/list-box";
import type { RoleCandidate, RoleLeadsUrlState } from "@/lib/types/roles";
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
import {
  ListBox,
  ListBoxHeader,
  ListBoxTabs,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleLeadsProps = {
  organizationId: string;
  orgSlug: string;
  roleStatus: RoleStatus;
  candidates: RoleCandidate[];
  initialUrlState: RoleLeadsUrlState;
  searchHref: string;
};

type SortMenuProps = {
  sort: RoleLeadSort;
  onSortChange: (sort: RoleLeadSort) => void;
};

type RoleLeadsBoxHeaderProps = {
  tabs: ListBoxTabItem[];
  languageMenu: FilterValueMenuProps;
  sortMenu: SortMenuProps;
};

type CommitLeadChangeInput = {
  leadId: string;
  nextCandidates: RoleCandidate[];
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
  candidates: RoleCandidate[],
  tab: RoleCandidatesTab,
): RoleCandidate[] {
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

function RoleLeadsBoxHeader({ tabs, languageMenu, sortMenu }: RoleLeadsBoxHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <ListBoxTabs items={tabs} />
      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <FilterValueMenu {...languageMenu} />
        <SortMenu {...sortMenu} />
      </div>
    </ListBoxHeader>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A decision is applied on screen first and rolled back on failure: it is almost
// always accepted, and waiting for a round trip to redraw the row reads as a stall.
/** A role's candidates under decision tabs, with browser-side filters and sort. */
export function RoleLeads({
  organizationId,
  orgSlug,
  roleStatus,
  candidates: initialCandidates,
  initialUrlState,
  searchHref,
}: RoleLeadsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [candidates, setCandidates] = useState(initialCandidates);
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
              ? "Shortlist people from search and they land here."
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
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <EmptyState
          icon={UsersThree}
          title={`Nobody ${ROLE_CANDIDATES_TAB_LABELS[urlState.tab].toLowerCase()}`}
          description="Candidates marked this way from their row or lead page show up here."
          placement={EmptyStatePlacement.InBox}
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
          placement={EmptyStatePlacement.InBox}
        />
      );
    }

    return (
      <RoleLeadList
        orgSlug={orgSlug}
        candidates={visibleCandidates}
        busyLeadId={busyLeadId}
        onSetStatus={handleSetStatus}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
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

      <ListBox>
        <RoleLeadsBoxHeader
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
      </ListBox>
    </div>
  );
}
