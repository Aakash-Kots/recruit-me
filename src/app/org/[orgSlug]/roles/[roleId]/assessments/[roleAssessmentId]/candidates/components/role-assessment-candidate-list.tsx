"use client";

import {
  FunnelSimple,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { RoleCandidateCards } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidate-cards";
import { useRoleCandidateDecisions } from "@/hooks/use-role-candidate-decisions";
import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { RoleStatus } from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { filterRoleCandidates } from "@/lib/helpers/roles/filter-role-candidates";
import { splitRoleCandidatesBySent } from "@/lib/helpers/roles/split-role-candidates-by-sent";
import type {
  RoleAssessmentSummary,
  RoleGridCandidate,
} from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { FilterBar } from "@/shared-components/filter-bar";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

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
  searchHref: string;
  /** Whether the viewer can send the assessment and decide on candidates' sends. */
  canManage: boolean;
};

type CandidateGroupProps = {
  title: string;
  count: number;
  /** Shown in place of the list while the group is empty. */
  emptyMessage: string;
  /** Sits between the heading and the list, such as why nobody can be sent it. */
  notice: string | null;
  children: ReactNode;
};

type DescribeSendBlockerInput = {
  roleAssessmentStatus: RoleAssessmentStatus;
  roleStatus: RoleStatus;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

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

function CandidateGroup({
  title,
  count,
  emptyMessage,
  notice,
  children,
}: CandidateGroupProps) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
          {count}
        </span>
      </h2>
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

// The filter is held in state alone: the page reads no search params, so it
// stays a plain link and a refresh starts unfiltered.
/** One role assessment's candidates: those sent it first, then the rest of the role with a Send each. */
export function RoleAssessmentCandidateList({
  organizationId,
  orgSlug,
  roleName,
  roleStatus,
  roleAssessment,
  candidates: serverCandidates,
  searchHref,
  canManage,
}: RoleAssessmentCandidateListProps) {
  const { candidates, pendingRoleCandidateIds, setStatus } =
    useRoleCandidateDecisions({ organizationId, candidates: serverCandidates });
  const [query, setQuery] = useState("");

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

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        query={query}
        onQueryChange={setQuery}
        placeholder="Filter candidates, e.g. lang=go"
        qualifierKeys={ROLE_CANDIDATE_FILTER_KEYS}
      />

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
        <>
          <CandidateGroup
            title="Sent"
            count={sent.length}
            emptyMessage="Nobody has been sent this assessment yet."
            notice={null}
          >
            <RoleCandidateCards {...cardProps} candidates={sent} />
          </CandidateGroup>
          <CandidateGroup
            title="Not sent"
            count={notSent.length}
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
            <RoleCandidateCards {...cardProps} candidates={notSent} />
          </CandidateGroup>
        </>
      )}
    </div>
  );
}
