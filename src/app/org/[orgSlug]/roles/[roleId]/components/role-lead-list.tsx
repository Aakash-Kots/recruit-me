"use client";

import Link from "next/link";
import { CandidateAssessmentLink } from "@/app/org/[orgSlug]/components/candidate-assessment-link";
import { LeadDecisionMenu } from "@/app/org/[orgSlug]/components/lead-decision-menu";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadDecisionMenuTriggerKind, type LeadStatus } from "@/lib/enums/leads";
import { cn } from "@/lib/helpers/common/cn";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidate } from "@/lib/types/roles";
import { ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleLeadListProps = {
  orgSlug: string;
  candidates: RoleCandidate[];
  busyLeadId: string | null;
  onSetStatus: (leadId: string, status: LeadStatus) => void;
};

type LeadListRowProps = {
  orgSlug: string;
  entry: RoleCandidate;
  isBusy: boolean;
  onSetStatus: (status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function LeadListRow({ orgSlug, entry, isBusy, onSetStatus }: LeadListRowProps) {
  const { candidate } = entry;
  const facts = [
    candidate.location,
    candidate.yearsExperience === null ? null : `${candidate.yearsExperience} yrs`,
  ].filter((fact): fact is string => fact !== null && fact.length > 0);
  const summary = [
    candidate.headline,
    entry.languages.length === 0 ? null : entry.languages.join(", "),
  ].filter((part): part is string => part !== null && part.length > 0);

  return (
    <div className={cn("transition-opacity", isBusy && "opacity-60")} aria-busy={isBusy}>
      <ListBoxRow isInteractive>
        <UserAvatar name={candidate.name} image={candidate.image} size={AvatarSize.Md} />

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <Link
              href={buildOrgLeadRoute({ slug: orgSlug, leadId: entry.leadId })}
              className="hover:text-primary focus-visible:ring-ring/50 min-w-0 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
            >
              {candidate.name}
            </Link>
            {facts.length === 0 ? null : (
              <span className="text-muted-foreground text-xs">{facts.join(" · ")}</span>
            )}
          </div>
          {summary.length === 0 ? null : (
            <p className="text-muted-foreground truncate text-xs">{summary.join(" · ")}</p>
          )}
        </div>

        <div className="hidden w-56 shrink-0 flex-wrap items-center gap-1.5 md:flex">
          {entry.assessments.length === 0 ? (
            <span className="text-muted-foreground text-xs">No assessment yet</span>
          ) : (
            entry.assessments.map((assessment) => (
              <CandidateAssessmentLink
                key={assessment.id}
                orgSlug={orgSlug}
                assessment={assessment}
              />
            ))
          )}
        </div>

        <div className="hidden w-24 shrink-0 sm:flex">
          <StatusLabel
            tone={LEAD_STATUS_TONES[entry.status]}
            label={LEAD_STATUS_LABELS[entry.status]}
          />
        </div>

        <LeadDecisionMenu
          trigger={{ kind: LeadDecisionMenuTriggerKind.Icon }}
          status={entry.status}
          isBusy={isBusy}
          onSetStatus={onSetStatus}
        />
      </ListBoxRow>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role's candidates as issue-style rows, each with its assessments and decision. */
export function RoleLeadList({
  orgSlug,
  candidates,
  busyLeadId,
  onSetStatus,
}: RoleLeadListProps) {
  return (
    <ListBoxRows>
      {candidates.map((entry) => (
        <LeadListRow
          key={entry.leadId}
          orgSlug={orgSlug}
          entry={entry}
          isBusy={busyLeadId === entry.leadId}
          onSetStatus={(status) => onSetStatus(entry.leadId, status)}
        />
      ))}
    </ListBoxRows>
  );
}
