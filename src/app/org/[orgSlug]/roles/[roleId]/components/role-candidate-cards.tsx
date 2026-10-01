"use client";

import Link from "next/link";
import { CandidateAssessmentLink } from "@/app/org/[orgSlug]/components/candidate-assessment-link";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { RoleCandidateDecisionMenu } from "@/app/org/[orgSlug]/components/role-candidate-decision-menu";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { ASSESSMENT_RESENDABLE_STATUSES } from "@/lib/constants/assessments";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_STATUS_TONES,
} from "@/lib/constants/role-candidates";
import {
  RoleAssessmentStatus,
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import {
  RoleCandidateDecisionMenuTriggerKind,
  RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { cn } from "@/lib/helpers/common/cn";
import { buildOrgRoleCandidateRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  RoleAssessmentSummary,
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
  /** The assessment every card shows; null shows each card's sent assessments instead. */
  roleAssessment: RoleAssessmentSummary | null;
  /** The role's assessments, which a card offers to send while none is picked. */
  roleAssessments: RoleAssessmentSummary[];
  candidates: RoleGridCandidate[];
  /** False for anyone but a manager, and for everyone once the role is closed. */
  canSend: boolean;
  /** Role candidates whose decision is on screen but not yet confirmed by the server. */
  pendingRoleCandidateIds: ReadonlySet<string>;
  onSetStatus: (roleCandidateId: string, status: RoleCandidateStatus) => void;
};

type CandidateIdentityProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
};

type CandidateAssessmentProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  roleCandidateId: string;
  roleAssessment: RoleAssessmentSummary;
  cell: RoleGridCell;
  isSendable: boolean;
};

type CandidateSentAssessmentsProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  roleCandidateId: string;
  cells: RoleGridCell[];
  /** Those the candidate can be sent now; empty hides the send control. */
  sendableRoleAssessments: RoleAssessmentSummary[];
};

type CandidateDecisionProps = {
  status: RoleCandidateStatus;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

type CandidateCardProps = Omit<
  RoleCandidateCardsProps,
  "candidates" | "pendingRoleCandidateIds" | "onSetStatus"
> & {
  entry: RoleGridCandidate;
  isPending: boolean;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

type IsCellSendableInput = {
  roleAssessment: RoleAssessmentSummary;
  cell: RoleGridCell;
  roleCandidateStatus: RoleCandidateStatus;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A draft or archived assessment can't be sent; nor can one the candidate
// still has open, a duplicate.
function isCellSendable({
  roleAssessment,
  cell,
  roleCandidateStatus,
}: IsCellSendableInput): boolean {
  return (
    roleAssessment.status === RoleAssessmentStatus.Active &&
    roleCandidateStatus === RoleCandidateStatus.Active &&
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
    <div className="flex min-w-0 items-center gap-3 sm:max-w-64">
      <UserAvatar
        name={candidate.name}
        image={candidate.image}
        size={AvatarSize.Md}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link
          href={buildOrgRoleCandidateRoute({
            slug: orgSlug,
            roleCandidateId: entry.roleCandidateId,
          })}
          className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
        >
          {candidate.name}
        </Link>
        {candidate.headline === null ? null : (
          <span className="text-muted-foreground truncate text-xs">
            {candidate.headline}
          </span>
        )}
      </div>
    </div>
  );
}

// A declined, expired or cancelled assessment keeps its pill beside the Send,
// so the reason a resend is on offer stays visible. When the eval labels no
// longer fit the row, they drop to bare meters (named on hover) between dividers.
function CandidateAssessment({
  organizationId,
  orgSlug,
  roleName,
  roleCandidateId,
  roleAssessment,
  cell,
  isSendable,
}: CandidateAssessmentProps) {
  const sendForm = isSendable ? (
    <IssueAssessmentForm
      organizationId={organizationId}
      trigger={IssueAssessmentTrigger.Inline}
      targetKind={IssueAssessmentTargetKind.RoleCandidate}
      roleCandidates={[
        { roleCandidateId, roleName, roleAssessments: [roleAssessment] },
      ]}
      initialRoleAssessmentId={roleAssessment.id}
    />
  ) : null;

  const { assessment } = cell;
  return (
    <div className="@container min-w-0 sm:flex-1">
      <div className="divide-border flex flex-wrap items-center gap-y-1 divide-x sm:justify-end">
        <div className="flex items-center gap-2 pr-3 last:pr-0">
          {assessment === null ? (
            <span className="text-muted-foreground text-xs">Not sent</span>
          ) : (
            <CandidateAssessmentLink
              orgSlug={orgSlug}
              assessment={assessment}
            />
          )}
          {sendForm}
        </div>
        {assessment === null
          ? null
          : cell.evals.map((evalCell) => {
              const { label } = ASSESSMENT_EVAL_CATALOG[evalCell.eval];
              return (
                <span
                  key={evalCell.eval}
                  title={label}
                  className="flex items-center gap-1.5 px-3 last:pr-0"
                >
                  <span className="text-muted-foreground sr-only shrink-0 text-xs @3xl:not-sr-only">
                    {label}
                  </span>
                  <EvalCellValue
                    orgSlug={orgSlug}
                    assessmentId={assessment.id}
                    cell={evalCell}
                  />
                </span>
              );
            })}
      </div>
    </div>
  );
}

// Outside one assessment, a card lists only what the candidate was actually sent,
// in the role's order, each titled so the pills can be told apart. A lone
// sendable assessment is preselected, so the dialog opens ready to send.
function CandidateSentAssessments({
  organizationId,
  orgSlug,
  roleName,
  roleCandidateId,
  cells,
  sendableRoleAssessments,
}: CandidateSentAssessmentsProps) {
  const sentAssessments = cells.flatMap((cell) =>
    cell.assessment === null ? [] : [cell.assessment],
  );

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 sm:flex-1 sm:justify-end">
      {sentAssessments.length === 0 ? (
        <span className="text-muted-foreground text-xs">
          No assessments sent
        </span>
      ) : (
        sentAssessments.map((assessment) => (
          <span key={assessment.id} className="flex min-w-0 items-center gap-2">
            <span className="text-muted-foreground truncate text-xs">
              {assessment.briefTitle}
            </span>
            <CandidateAssessmentLink
              orgSlug={orgSlug}
              assessment={assessment}
            />
          </span>
        ))
      )}
      {sendableRoleAssessments.length === 0 ? null : (
        <IssueAssessmentForm
          organizationId={organizationId}
          trigger={IssueAssessmentTrigger.RowIcon}
          targetKind={IssueAssessmentTargetKind.RoleCandidate}
          roleCandidates={[
            {
              roleCandidateId,
              roleName,
              roleAssessments: sendableRoleAssessments,
            },
          ]}
          initialRoleAssessmentId={
            sendableRoleAssessments.length === 1
              ? sendableRoleAssessments[0]?.id
              : undefined
          }
        />
      )}
    </div>
  );
}

function CandidateDecision({ status, onSetStatus }: CandidateDecisionProps) {
  return (
    <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
      <StatusLabel
        tone={ROLE_CANDIDATE_STATUS_TONES[status]}
        label={ROLE_CANDIDATE_STATUS_LABELS[status]}
      />
      <RoleCandidateDecisionMenu
        trigger={{ kind: RoleCandidateDecisionMenuTriggerKind.Icon }}
        status={status}
        onSetStatus={onSetStatus}
      />
    </div>
  );
}

function CandidateCard({
  organizationId,
  orgSlug,
  roleName,
  roleAssessment,
  roleAssessments,
  canSend,
  entry,
  isPending,
  onSetStatus,
}: CandidateCardProps) {
  const cell =
    roleAssessment === null
      ? undefined
      : entry.cells.find(
          (candidateCell) =>
            candidateCell.roleAssessmentId === roleAssessment.id,
        );

  return (
    <Card
      aria-busy={isPending}
      className={cn(
        "gap-3 p-4 transition-opacity sm:flex-row sm:items-center sm:gap-4",
        isPending && "opacity-60",
      )}
    >
      <CandidateIdentity orgSlug={orgSlug} entry={entry} />
      {roleAssessment === null ? (
        <CandidateSentAssessments
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleName={roleName}
          roleCandidateId={entry.roleCandidateId}
          cells={entry.cells}
          sendableRoleAssessments={
            canSend
              ? roleAssessments.filter((candidateRoleAssessment) => {
                  const candidateCell = entry.cells.find(
                    (entryCell) =>
                      entryCell.roleAssessmentId === candidateRoleAssessment.id,
                  );
                  return (
                    candidateCell !== undefined &&
                    isCellSendable({
                      roleAssessment: candidateRoleAssessment,
                      cell: candidateCell,
                      roleCandidateStatus: entry.status,
                    })
                  );
                })
              : []
          }
        />
      ) : cell === undefined ? null : (
        <CandidateAssessment
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleName={roleName}
          roleCandidateId={entry.roleCandidateId}
          roleAssessment={roleAssessment}
          cell={cell}
          isSendable={
            canSend &&
            isCellSendable({
              roleAssessment,
              cell,
              roleCandidateStatus: entry.status,
            })
          }
        />
      )}
      <CandidateDecision status={entry.status} onSetStatus={onSetStatus} />
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role's candidates as cards, each showing their progress on one assessment or on every one they were sent. */
export function RoleCandidateCards({
  candidates,
  pendingRoleCandidateIds,
  onSetStatus,
  ...cardProps
}: RoleCandidateCardsProps) {
  return (
    <div className="flex flex-col gap-2">
      {candidates.map((entry) => (
        <CandidateCard
          key={entry.roleCandidateId}
          {...cardProps}
          entry={entry}
          isPending={pendingRoleCandidateIds.has(entry.roleCandidateId)}
          onSetStatus={(status) => onSetStatus(entry.roleCandidateId, status)}
        />
      ))}
    </div>
  );
}
