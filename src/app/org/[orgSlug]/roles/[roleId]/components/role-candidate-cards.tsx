"use client";

import Link from "next/link";
import { CandidateAssessmentLink } from "@/app/org/[orgSlug]/components/candidate-assessment-link";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { LeadDecisionMenu } from "@/app/org/[orgSlug]/components/lead-decision-menu";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { ASSESSMENT_RESENDABLE_STATUSES } from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import {
  AssessmentBriefStatus,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadDecisionMenuTriggerKind, LeadStatus } from "@/lib/enums/leads";
import { cn } from "@/lib/helpers/common/cn";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  RoleBriefColumn,
  RoleGridCandidate,
  RoleGridCell,
} from "@/lib/types/roles";
import { Card } from "@/shadcn-components/card";
import { EvalCellValue } from "@/shared-components/eval-cell-value";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateCardsProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  /** The assessment every card shows; null while the role has none. */
  column: RoleBriefColumn | null;
  candidates: RoleGridCandidate[];
  /** False for anyone but a manager, and for everyone once the role is closed. */
  canSend: boolean;
  busyLeadId: string | null;
  onSetStatus: (leadId: string, status: LeadStatus) => void;
};

type CandidateIdentityProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
};

type CandidateAssessmentProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  leadId: string;
  column: RoleBriefColumn;
  cell: RoleGridCell;
  isSendable: boolean;
};

type CandidateDecisionProps = {
  status: LeadStatus;
  isBusy: boolean;
  onSetStatus: (status: LeadStatus) => void;
};

type CandidateCardProps = Omit<
  RoleCandidateCardsProps,
  "candidates" | "busyLeadId" | "onSetStatus"
> & {
  entry: RoleGridCandidate;
  isBusy: boolean;
  onSetStatus: (status: LeadStatus) => void;
};

type IsCellSendableInput = {
  column: RoleBriefColumn;
  cell: RoleGridCell;
  leadStatus: LeadStatus;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A brief taken off the role, a draft, or an archived one can't be sent; nor can
// one the candidate still has open, which the server would refuse as a duplicate.
function isCellSendable({ column, cell, leadStatus }: IsCellSendableInput): boolean {
  return (
    column.isAttached &&
    column.brief.status === AssessmentBriefStatus.Active &&
    leadStatus === LeadStatus.Active &&
    (cell.assessment === null ||
      ASSESSMENT_RESENDABLE_STATUSES.includes(cell.assessment.status))
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateIdentity({ orgSlug, entry }: CandidateIdentityProps) {
  const { candidate } = entry;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <UserAvatar name={candidate.name} image={candidate.image} size={AvatarSize.Md} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: entry.leadId })}
          className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
        >
          {candidate.name}
        </Link>
        {candidate.headline === null ? null : (
          <span className="text-muted-foreground truncate text-xs">{candidate.headline}</span>
        )}
      </div>
    </div>
  );
}

// A declined, expired or cancelled assessment keeps its pill beside the Send,
// so the reason a resend is on offer stays visible.
function CandidateAssessment({
  organizationId,
  orgSlug,
  roleName,
  leadId,
  column,
  cell,
  isSendable,
}: CandidateAssessmentProps) {
  const sendForm = isSendable ? (
    <IssueAssessmentForm
      organizationId={organizationId}
      trigger={IssueAssessmentTrigger.Inline}
      targetKind={IssueAssessmentTargetKind.Lead}
      leads={[{ leadId, roleName, briefs: [column.brief] }]}
      initialBriefId={column.brief.id}
    />
  ) : null;

  if (cell.assessment === null) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-xs">Not sent</span>
        {sendForm}
      </div>
    );
  }

  const { assessment } = cell;
  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex items-center gap-1">
        <CandidateAssessmentLink orgSlug={orgSlug} assessment={assessment} />
        {sendForm}
      </div>
      {cell.evals.length === 0 ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {cell.evals.map((evalCell) => (
            <span key={evalCell.eval} className="flex items-center gap-1.5">
              <span className="text-muted-foreground text-xs">
                {ASSESSMENT_EVAL_CATALOG[evalCell.eval].label}
              </span>
              <EvalCellValue orgSlug={orgSlug} assessmentId={assessment.id} cell={evalCell} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function CandidateDecision({ status, isBusy, onSetStatus }: CandidateDecisionProps) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <StatusLabel tone={LEAD_STATUS_TONES[status]} label={LEAD_STATUS_LABELS[status]} />
      <LeadDecisionMenu
        trigger={{ kind: LeadDecisionMenuTriggerKind.Icon }}
        status={status}
        isBusy={isBusy}
        onSetStatus={onSetStatus}
      />
    </div>
  );
}

function CandidateCard({
  organizationId,
  orgSlug,
  roleName,
  column,
  canSend,
  entry,
  isBusy,
  onSetStatus,
}: CandidateCardProps) {
  const cell =
    column === null
      ? undefined
      : entry.cells.find((candidateCell) => candidateCell.briefId === column.brief.id);

  return (
    <Card
      aria-busy={isBusy}
      className={cn(
        "gap-3 p-4 transition-opacity sm:flex-row sm:items-center sm:gap-4",
        isBusy && "opacity-60",
      )}
    >
      <CandidateIdentity orgSlug={orgSlug} entry={entry} />
      {column === null || cell === undefined ? null : (
        <CandidateAssessment
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleName={roleName}
          leadId={entry.leadId}
          column={column}
          cell={cell}
          isSendable={canSend && isCellSendable({ column, cell, leadStatus: entry.status })}
        />
      )}
      <CandidateDecision status={entry.status} isBusy={isBusy} onSetStatus={onSetStatus} />
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role's candidates as cards, each showing their progress on one assessment. */
export function RoleCandidateCards({
  candidates,
  busyLeadId,
  onSetStatus,
  ...cardProps
}: RoleCandidateCardsProps) {
  return (
    <div className="flex flex-col gap-2">
      {candidates.map((entry) => (
        <CandidateCard
          key={entry.leadId}
          {...cardProps}
          entry={entry}
          isBusy={busyLeadId === entry.leadId}
          onSetStatus={(status) => onSetStatus(entry.leadId, status)}
        />
      ))}
    </div>
  );
}
