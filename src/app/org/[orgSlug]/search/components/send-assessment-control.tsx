"use client";

import Link from "next/link";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { ROLE_CANDIDATE_STATUS_LABELS, ROLE_CANDIDATE_STATUS_TONES } from "@/lib/constants/role-candidates";
import {
  IssueAssessmentTargetKind,
  IssueAssessmentTrigger,
} from "@/lib/enums/assessments";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { buildOrgRoleCandidateRoute } from "@/lib/helpers/routes/build-org-route";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import type { SendAssessmentContext } from "@/lib/types/roles";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendAssessmentControlProps = {
  candidateProfileId: string;
  sendAssessment: SendAssessmentContext;
  /** The roles this person is already in, as the card knows them. */
  roleCandidates: CandidateRoleSummary[];
  onRoleCandidateAdded: (roleCandidate: CandidateRoleSummary) => void;
};

type ExistingRoleCandidateBadgesProps = {
  orgSlug: string;
  roleCandidates: CandidateRoleSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A badge per role rather than a count: which process somebody is in is the
// fact a recruiter is scanning for, and it is also the link into that role candidate.
/** Where this person already stands, one badge per role. */
function ExistingRoleCandidateBadges({ orgSlug, roleCandidates }: ExistingRoleCandidateBadgesProps) {
  return roleCandidates.map((roleCandidate) => (
    <Link
      key={roleCandidate.roleCandidateId}
      href={buildOrgRoleCandidateRoute({ slug: orgSlug, roleCandidateId: roleCandidate.roleCandidateId })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
    >
      <StatusLabel
        tone={ROLE_CANDIDATE_STATUS_TONES[roleCandidate.status]}
        label={
          roleCandidate.status === RoleCandidateStatus.Active
            ? roleCandidate.roleName
            : `${roleCandidate.roleName} · ${ROLE_CANDIDATE_STATUS_LABELS[roleCandidate.status]}`
        }
      />
    </Link>
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Sending creates the role candidate when the role does not hold them yet, so there is
// no separate add step: a role's candidates are the people it has assessed.
/** Shows where a candidate already stands, and sends them one of a role's briefs. */
export function SendAssessmentControl({
  candidateProfileId,
  sendAssessment,
  roleCandidates,
  onRoleCandidateAdded,
}: SendAssessmentControlProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
      <ExistingRoleCandidateBadges orgSlug={sendAssessment.orgSlug} roleCandidates={roleCandidates} />

      {sendAssessment.canSend && sendAssessment.roles.length > 0 ? (
        <IssueAssessmentForm
          organizationId={sendAssessment.organizationId}
          trigger={IssueAssessmentTrigger.Outline}
          targetKind={IssueAssessmentTargetKind.Role}
          candidateProfileId={candidateProfileId}
          roles={sendAssessment.roles}
          onSent={(sent) => onRoleCandidateAdded(sent.roleCandidate)}
        />
      ) : null}
    </div>
  );
}
