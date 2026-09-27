import Link from "next/link";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import { DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadStatus } from "@/lib/enums/leads";
import {
  buildOrgAssessmentRoute,
  buildOrgCandidateRoute,
  buildOrgLeadRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  WorkspaceCandidate,
  WorkspaceCandidateLead,
} from "@/lib/types/candidates";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { ListBoxRow } from "@/shared-components/list-box";
import { StageIndicator } from "@/shared-components/stage-indicator";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateRowProps = {
  orgSlug: string;
  entry: WorkspaceCandidate;
};

type CandidateLeadLineProps = {
  orgSlug: string;
  lead: WorkspaceCandidateLead;
};

type CandidateAssessmentLinkProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateLeadLine({ orgSlug, lead }: CandidateLeadLineProps) {
  return (
    <li>
      <Link
        href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
        className="hover:bg-muted focus-visible:ring-ring/50 flex min-w-0 cursor-pointer items-center gap-3 rounded-sm px-1.5 py-0.5 outline-none focus-visible:ring-[3px]"
      >
        <span className="text-muted-foreground w-36 shrink-0 truncate font-mono text-xs">
          {lead.roleName}
        </span>
        <span className="min-w-0 flex-1">
          <StageIndicator
            stageName={lead.stageName}
            stageIndex={lead.stageIndex}
            stageCount={lead.stageCount}
          />
        </span>
        {lead.status === LeadStatus.Active ? null : (
          <StatusLabel
            tone={LEAD_STATUS_TONES[lead.status]}
            label={LEAD_STATUS_LABELS[lead.status]}
          />
        )}
      </Link>
    </li>
  );
}

function CandidateAssessmentLink({ orgSlug, assessment }: CandidateAssessmentLinkProps) {
  return (
    <Link
      href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: assessment.id })}
      aria-label={`Assessment: ${assessment.briefTitle}`}
      title={assessment.briefTitle}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
    >
      <AssessmentStatusLabel
        status={assessment.status}
        isOverdue={assessment.isOverdue}
        audience={DashboardAudience.Business}
      />
    </Link>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One tracked person: who they are, their latest assessment, and a line per lead. */
export function CandidateRow({ orgSlug, entry }: CandidateRowProps) {
  const { candidate, leads, latestAssessment } = entry;
  const facts = [candidate.headline, candidate.location].filter(
    (fact): fact is string => fact !== null && fact.length > 0,
  );

  return (
    <ListBoxRow>
      <div className="self-start">
        <UserAvatar name={candidate.name} image={candidate.image} size={AvatarSize.Md} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Link
              href={buildOrgCandidateRoute({
                slug: orgSlug,
                candidateProfileId: candidate.candidateProfileId,
              })}
              className="hover:text-primary focus-visible:ring-ring/50 w-fit min-w-0 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
            >
              {candidate.name}
            </Link>
            {facts.length === 0 ? null : (
              <p className="text-muted-foreground truncate text-xs">{facts.join(" · ")}</p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {latestAssessment === null ? null : (
              <CandidateAssessmentLink orgSlug={orgSlug} assessment={latestAssessment} />
            )}
          </div>
        </div>

        <ul aria-label={`${candidate.name}'s leads`} className="-mx-1.5 flex flex-col gap-0.5">
          {leads.map((lead) => (
            <CandidateLeadLine key={lead.leadId} orgSlug={orgSlug} lead={lead} />
          ))}
        </ul>
      </div>
    </ListBoxRow>
  );
}
