"use client";

import Link from "next/link";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import {
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { LeadStatus } from "@/lib/enums/leads";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { SendAssessmentContext } from "@/lib/types/roles";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendAssessmentControlProps = {
  candidateProfileId: string;
  sendAssessment: SendAssessmentContext;
  /** The roles this person is already in, as the card knows them. */
  leads: CandidateLeadSummary[];
  onLeadAdded: (lead: CandidateLeadSummary) => void;
};

type ExistingLeadBadgesProps = {
  orgSlug: string;
  leads: CandidateLeadSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A badge per role rather than a count: which process somebody is in is the
// fact a recruiter is scanning for, and it is also the link into that lead.
/** Where this person already stands, one badge per role. */
function ExistingLeadBadges({ orgSlug, leads }: ExistingLeadBadgesProps) {
  return leads.map((lead) => (
    <Link
      key={lead.leadId}
      href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
    >
      <StatusLabel
        tone={LEAD_STATUS_TONES[lead.status]}
        label={
          lead.status === LeadStatus.Active
            ? lead.roleName
            : `${lead.roleName} · ${LEAD_STATUS_LABELS[lead.status]}`
        }
      />
    </Link>
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Sending creates the lead when the role does not hold them yet, so there is
// no separate add step: a role's candidates are the people it has assessed.
/** Shows where a candidate already stands, and sends them one of a role's briefs. */
export function SendAssessmentControl({
  candidateProfileId,
  sendAssessment,
  leads,
  onLeadAdded,
}: SendAssessmentControlProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
      <ExistingLeadBadges orgSlug={sendAssessment.orgSlug} leads={leads} />

      {sendAssessment.canSend && sendAssessment.roles.length > 0 ? (
        <IssueAssessmentForm
          organizationId={sendAssessment.organizationId}
          trigger={IssueAssessmentTrigger.Outline}
          targetKind={IssueAssessmentTargetKind.Role}
          candidateProfileId={candidateProfileId}
          roles={sendAssessment.roles}
          onSent={(sent) => onLeadAdded(sent.lead)}
        />
      ) : null}
    </div>
  );
}
