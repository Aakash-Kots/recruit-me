"use client";

import {
  Circle,
  FunnelSimple,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CandidateRow } from "@/app/org/[orgSlug]/candidates/components/candidate-row";
import { CANDIDATES_FILTER_KEYS } from "@/lib/constants/candidates";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import {
  CandidateRoleScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { buildCandidatesSearchParams } from "@/lib/helpers/candidates/build-candidates-search-params";
import { filterWorkspaceCandidates } from "@/lib/helpers/candidates/filter-workspace-candidates";
import { listCandidateFilterOptions } from "@/lib/helpers/candidates/list-candidate-filter-options";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import { toggleFilterQueryValue } from "@/lib/helpers/common/toggle-filter-query-value";
import type {
  CandidatesUrlState,
  WorkspaceCandidate,
} from "@/lib/types/candidates";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { FilterValueMenu } from "@/shared-components/filter-value-menu";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TrackedCandidatesProps = {
  orgSlug: string;
  candidates: WorkspaceCandidate[];
  initialUrlState: CandidatesUrlState;
  searchHref: string;
};

type TrackedCandidatesBoxHeaderProps = {
  candidates: WorkspaceCandidate[];
  urlState: CandidatesUrlState;
  filter: ParsedFilterQuery<CandidatesFilterKey>;
  onScopeChange: (scope: CandidateRoleScope) => void;
  onToggleQualifier: (key: CandidatesFilterKey, value: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Each tab counts what it would show under the current filters, so switching
// never lands on a number that disagrees with the rows.
function TrackedCandidatesBoxHeader({
  candidates,
  urlState,
  filter,
  onScopeChange,
  onToggleQualifier,
}: TrackedCandidatesBoxHeaderProps) {
  const roleTokens = (filter.qualifiers[CandidatesFilterKey.Role] ?? []).map(toFilterToken);
  const options = listCandidateFilterOptions({
    candidates,
    scope: urlState.scope,
    selectedRoleTokens: roleTokens,
  });

  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <ListBoxTabs
        items={[
          {
            kind: ListBoxTabKind.Button,
            label: "Active",
            count: filterWorkspaceCandidates({ candidates, scope: CandidateRoleScope.Active, filter }).length,
            isActive: urlState.scope === CandidateRoleScope.Active,
            icon: Circle,
            onSelect: () => onScopeChange(CandidateRoleScope.Active),
          },
          {
            kind: ListBoxTabKind.Button,
            label: "All",
            count: filterWorkspaceCandidates({ candidates, scope: CandidateRoleScope.All, filter }).length,
            isActive: urlState.scope === CandidateRoleScope.All,
            icon: UsersThree,
            onSelect: () => onScopeChange(CandidateRoleScope.All),
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <FilterValueMenu
          label="Role"
          emptyLabel="No roles"
          options={options.roleNames}
          selectedTokens={roleTokens}
          onToggle={(option) => onToggleQualifier(CandidatesFilterKey.Role, option)}
        />
        <FilterValueMenu
          label="Status"
          emptyLabel="No statuses"
          options={options.statuses.map((status) => ROLE_CANDIDATE_STATUS_LABELS[status])}
          selectedTokens={(filter.qualifiers[CandidatesFilterKey.Status] ?? []).map(toFilterToken)}
          onToggle={(option) => onToggleQualifier(CandidatesFilterKey.Status, option)}
        />
      </div>
    </ListBoxHeader>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Tracked candidates in one list box, scoped and filtered in the browser with the state kept in the URL. */
export function TrackedCandidates({
  orgSlug,
  candidates,
  initialUrlState,
  searchHref,
}: TrackedCandidatesProps) {
  const pathname = usePathname();
  const [urlState, setUrlState] = useState(initialUrlState);

  const filter = parseFilterQuery({
    query: urlState.query,
    qualifierKeys: CANDIDATES_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    CANDIDATES_FILTER_KEYS.some((key) => (filter.qualifiers[key] ?? []).length > 0);
  const visibleCandidates = filterWorkspaceCandidates({
    candidates,
    scope: urlState.scope,
    filter,
  });

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload every candidate on each keystroke.
  function updateUrlState(nextUrlState: CandidatesUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildCandidatesSearchParams(nextUrlState);
    window.history.replaceState(null, "", nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  function renderBody() {
    if (candidates.length === 0) {
      return (
        <EmptyState
          icon={UsersThree}
          title="No candidates yet"
          description="Send people an assessment from search and they show up here, one row per person."
          action={
            <PrimaryCtaButton asChild size="sm" className="cursor-pointer">
              <Link href={searchHref}>
                <MagnifyingGlass aria-hidden />
                Find candidates
              </Link>
            </PrimaryCtaButton>
          }
          placement={EmptyStatePlacement.InBox}
        />
      );
    }

    if (visibleCandidates.length === 0 && hasFilters) {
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

    if (visibleCandidates.length === 0) {
      return (
        <EmptyState
          icon={UsersThree}
          title="No active candidates"
          description="Everyone you track has been hired, rejected or has withdrawn. Switch to All to see them."
          placement={EmptyStatePlacement.InBox}
        />
      );
    }

    return (
      <ListBoxRows>
        {visibleCandidates.map((entry) => (
          <CandidateRow key={entry.candidate.candidateProfileId} orgSlug={orgSlug} entry={entry} />
        ))}
      </ListBoxRows>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        query={urlState.query}
        onQueryChange={(query) => updateUrlState({ ...urlState, query })}
        placeholder="Filter candidates, e.g. role=backend status=hired"
        qualifierKeys={CANDIDATES_FILTER_KEYS}
      />

      <ListBox>
        <TrackedCandidatesBoxHeader
          candidates={candidates}
          urlState={urlState}
          filter={filter}
          onScopeChange={(scope) => updateUrlState({ ...urlState, scope })}
          onToggleQualifier={(key, value) =>
            updateUrlState({
              ...urlState,
              query: toggleFilterQueryValue({
                query: urlState.query,
                qualifierKeys: CANDIDATES_FILTER_KEYS,
                key,
                value,
              }),
            })
          }
        />
        {renderBody()}
      </ListBox>
    </div>
  );
}
