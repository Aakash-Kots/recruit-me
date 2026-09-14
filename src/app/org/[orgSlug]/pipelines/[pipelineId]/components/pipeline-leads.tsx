"use client";

import {
  CaretDown,
  Check,
  Circle,
  FunnelSimple,
  MagnifyingGlass,
  UsersThree,
  Warning,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  moveWorkspaceLead,
  setWorkspaceLeadStatus,
} from "@/app/org/[orgSlug]/actions";
import { PipelineFilterBar } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-filter-bar";
import { PipelineLeadList } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-lead-list";
import { StageColumn } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/stage-column";
import {
  PIPELINE_LEAD_FILTER_KEYS,
  PIPELINE_LEAD_SORT_LABELS,
} from "@/lib/constants/pipelines";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { LeadStatus } from "@/lib/enums/leads";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsView,
  PipelineStatus,
} from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import { toggleFilterQueryValue } from "@/lib/helpers/common/toggle-filter-query-value";
import { buildPipelineLeadsSearchParams } from "@/lib/helpers/pipelines/build-pipeline-leads-search-params";
import { filterBoardStages } from "@/lib/helpers/pipelines/filter-board-stages";
import { listPipelineLeadRows } from "@/lib/helpers/pipelines/list-pipeline-lead-rows";
import type { ActionResult } from "@/lib/types/api";
import type {
  BoardStage,
  PipelineLeadsUrlState,
} from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxTabs,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineLeadsProps = {
  organizationId: string;
  orgSlug: string;
  pipelineStatus: PipelineStatus;
  stages: BoardStage[];
  initialUrlState: PipelineLeadsUrlState;
  searchHref: string;
  closedHref: string;
};

type FilterValueMenuProps = {
  label: string;
  emptyLabel: string;
  options: string[];
  selectedTokens: string[];
  onToggle: (option: string) => void;
};

type SortMenuProps = {
  sort: PipelineLeadSort;
  onSortChange: (sort: PipelineLeadSort) => void;
};

type PipelineLeadsBoxHeaderProps = {
  activeCount: number;
  activeHref: string;
  closedHref: string;
  stageMenu: FilterValueMenuProps;
  languageMenu: FilterValueMenuProps;
  /** Null in the Board view, where columns keep the service order. */
  sortMenu: SortMenuProps | null;
};

type CommitLeadChangeInput = {
  leadId: string;
  nextStages: BoardStage[];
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

// Selecting keeps the menu open, so several stages or languages can be ticked
// in one visit.
function FilterValueMenu({
  label,
  emptyLabel,
  options,
  selectedTokens,
  onToggle,
}: FilterValueMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="cursor-pointer">
          {label}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Filter by {label.toLowerCase()}</DropdownMenuLabel>
        {options.length === 0 ? (
          <DropdownMenuItem disabled>{emptyLabel}</DropdownMenuItem>
        ) : (
          options.map((option) => (
            <DropdownMenuCheckboxItem
              key={option}
              checked={selectedTokens.includes(toFilterToken(option))}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={() => onToggle(option)}
              className="cursor-pointer"
            >
              {option}
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SortMenu({ sort, onSortChange }: SortMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="cursor-pointer">
          Sort: {PIPELINE_LEAD_SORT_LABELS[sort].toLowerCase()}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={sort}
          onValueChange={(value) => {
            const nextSort = Object.values(PipelineLeadSort).find((entry) => entry === value);
            if (nextSort !== undefined) onSortChange(nextSort);
          }}
        >
          {Object.values(PipelineLeadSort).map((option) => (
            <DropdownMenuRadioItem key={option} value={option} className="cursor-pointer">
              {PIPELINE_LEAD_SORT_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PipelineLeadsBoxHeader({
  activeCount,
  activeHref,
  closedHref,
  stageMenu,
  languageMenu,
  sortMenu,
}: PipelineLeadsBoxHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <ListBoxTabs
        items={[
          {
            kind: ListBoxTabKind.Link,
            label: "Active",
            count: activeCount,
            href: activeHref,
            isActive: true,
            icon: Circle,
          },
          {
            kind: ListBoxTabKind.Link,
            label: "Closed",
            href: closedHref,
            isActive: false,
            icon: Check,
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <FilterValueMenu {...stageMenu} />
        <FilterValueMenu {...languageMenu} />
        {sortMenu === null ? null : <SortMenu {...sortMenu} />}
      </div>
    </ListBoxHeader>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Moved on screen first and rolled back on failure: a move is almost always
// accepted, and waiting for a round trip to redraw a column reads as a stall.
/** A pipeline's active leads as a List or a Board over one shared state, with browser-side filters. */
export function PipelineLeads({
  organizationId,
  orgSlug,
  pipelineStatus,
  stages: initialStages,
  initialUrlState,
  searchHref,
  closedHref,
}: PipelineLeadsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [stages, setStages] = useState(initialStages);
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [urlState, setUrlState] = useState(initialUrlState);

  const filter = parseFilterQuery({
    query: urlState.query,
    qualifierKeys: PIPELINE_LEAD_FILTER_KEYS,
  });
  const hasFilters =
    filter.text.length > 0 ||
    PIPELINE_LEAD_FILTER_KEYS.some((key) => (filter.qualifiers[key] ?? []).length > 0);
  const visibleStages = filterBoardStages({ stages, filter });
  const visibleLeadCount = visibleStages.reduce((count, stage) => count + stage.leads.length, 0);
  const totalLeadCount = stages.reduce((count, stage) => count + stage.leads.length, 0);
  const stageSummaries = stages.map(({ leads: _leads, ...stage }) => stage);
  const languageOptions = [
    ...new Set(stages.flatMap((stage) => stage.leads.flatMap((lead) => lead.languages))),
  ].sort((left, right) => left.localeCompare(right));
  const search = buildPipelineLeadsSearchParams(urlState);
  const currentHref = search.length === 0 ? pathname : `${pathname}?${search}`;
  const isOpen = pipelineStatus === PipelineStatus.Open;

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the board on every keystroke.
  function updateUrlState(nextUrlState: PipelineLeadsUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildPipelineLeadsSearchParams(nextUrlState);
    window.history.replaceState(null, "", nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  function toggleQualifier(key: PipelineLeadFilterKey, value: string) {
    updateUrlState({
      ...urlState,
      query: toggleFilterQueryValue({
        query: urlState.query,
        qualifierKeys: PIPELINE_LEAD_FILTER_KEYS,
        key,
        value,
      }),
    });
  }

  // A rejected action (a dropped connection) rolls back like a refused one, so
  // the screen never keeps a change the server never saw.
  async function commitLeadChange({ leadId, nextStages, runAction }: CommitLeadChangeInput) {
    const previousStages = stages;
    setStages(nextStages);
    setBusyLeadId(leadId);
    setErrorMessage(null);

    try {
      const result = await runAction();
      if (!result.ok) {
        setStages(previousStages);
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setStages(previousStages);
      setErrorMessage(LEAD_CHANGE_UNREACHABLE_MESSAGE);
    } finally {
      setBusyLeadId(null);
    }
  }

  async function handleMove(leadId: string, toStageId: string) {
    const moved = stages.flatMap((stage) => stage.leads).find((lead) => lead.leadId === leadId);
    if (moved === undefined) return;

    await commitLeadChange({
      leadId,
      // The move restarts the stage clock, as the lead page counts it.
      nextStages: stages.map((stage) => {
        const remainingLeads = stage.leads.filter((lead) => lead.leadId !== leadId);
        return {
          ...stage,
          leads: stage.id === toStageId ? [...remainingLeads, { ...moved, daysInStage: 0 }] : remainingLeads,
        };
      }),
      runAction: () => moveWorkspaceLead({ organizationId, leadId, toStageId }),
    });
  }

  async function handleSetStatus(leadId: string, status: LeadStatus) {
    // A terminal status takes the lead off both views; it is still reachable
    // from the Closed list and from its own page.
    await commitLeadChange({
      leadId,
      nextStages: stages.map((stage) => ({
        ...stage,
        leads: stage.leads.filter((lead) => lead.leadId !== leadId),
      })),
      runAction: () => setWorkspaceLeadStatus({ organizationId, leadId, status }),
    });
  }

  function renderBody() {
    if (urlState.view === PipelineLeadsView.List && totalLeadCount === 0) {
      return (
        <EmptyState
          icon={UsersThree}
          title="No active leads"
          description={
            isOpen
              ? "Shortlist people from search and they land here, in the first stage."
              : "This pipeline is closed, so it takes no new leads."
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
      );
    }

    if (hasFilters && visibleLeadCount === 0) {
      return (
        <EmptyState
          icon={FunnelSimple}
          title="No leads match these filters"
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

    if (urlState.view === PipelineLeadsView.List) {
      return (
        <PipelineLeadList
          orgSlug={orgSlug}
          rows={listPipelineLeadRows({ stages: visibleStages, sort: urlState.sort })}
          stages={stageSummaries}
          busyLeadId={busyLeadId}
          onMove={handleMove}
          onSetStatus={handleSetStatus}
        />
      );
    }

    // Scrolls sideways rather than wrapping. Containment and `relative` keep the
    // columns and their sr-only text from widening the page past the scroller.
    return (
      <div className="relative flex gap-3 overflow-x-auto p-3 [contain:inline-size]">
        {visibleStages.map((stage, index) => (
          <StageColumn
            key={stage.id}
            orgSlug={orgSlug}
            stage={stage}
            stageIndex={index + 1}
            stages={stageSummaries}
            busyLeadId={busyLeadId}
            onMove={handleMove}
            onSetStatus={handleSetStatus}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PipelineFilterBar
        query={urlState.query}
        onQueryChange={(query) => updateUrlState({ ...urlState, query })}
        view={urlState.view}
        onViewChange={(view) => updateUrlState({ ...urlState, view })}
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
        <PipelineLeadsBoxHeader
          activeCount={visibleLeadCount}
          activeHref={currentHref}
          closedHref={closedHref}
          stageMenu={{
            label: "Stage",
            emptyLabel: "No stages",
            options: stageSummaries.map((stage) => stage.name),
            selectedTokens: (filter.qualifiers[PipelineLeadFilterKey.Stage] ?? []).map(toFilterToken),
            onToggle: (option) => toggleQualifier(PipelineLeadFilterKey.Stage, option),
          }}
          languageMenu={{
            label: "Language",
            emptyLabel: "No languages on these leads",
            options: languageOptions,
            selectedTokens: (filter.qualifiers[PipelineLeadFilterKey.Lang] ?? []).map(toFilterToken),
            onToggle: (option) => toggleQualifier(PipelineLeadFilterKey.Lang, option),
          }}
          sortMenu={
            urlState.view === PipelineLeadsView.List
              ? { sort: urlState.sort, onSortChange: (sort) => updateUrlState({ ...urlState, sort }) }
              : null
          }
        />
        {renderBody()}
      </ListBox>
    </div>
  );
}
