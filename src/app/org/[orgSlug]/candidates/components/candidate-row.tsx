import Link from "next/link";
import { CandidateAssessmentLink } from "@/app/org/[orgSlug]/components/candidate-assessment-link";
import {
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { ROLE_CANDIDATE_STATUS_LABELS, ROLE_CANDIDATE_STATUS_TONES } from "@/lib/constants/role-candidates";
import { DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import {
  buildOrgCandidateRoute,
  buildOrgRoleCandidateRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  WorkspaceCandidate,
  WorkspaceCandidateRole,
} from "@/lib/types/candidates";
import { ListBoxRow } from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateRowProps = {
  orgSlug: string;
  entry: WorkspaceCandidate;
};

type CandidateRoleLineProps = {
  orgSlug: string;
  roleCandidate: WorkspaceCandidateRole;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateRoleLine({ orgSlug, roleCandidate }: CandidateRoleLineProps) {
  return (
    <li>
      <Link
        href={buildOrgRoleCandidateRoute({ slug: orgSlug, roleCandidateId: roleCandidate.roleCandidateId })}
        className="hover:bg-muted focus-visible:ring-ring/50 flex min-w-0 cursor-pointer items-center gap-3 rounded-sm px-1.5 py-0.5 outline-none focus-visible:ring-[3px]"
      >
        <span className="text-muted-foreground w-36 shrink-0 truncate font-mono text-xs">
          {roleCandidate.roleName}
        </span>
        <span className="flex min-w-0 flex-1 items-center">
          {roleCandidate.latestAssessmentStatus === null ? (
            <span className="text-muted-foreground text-xs">No assessment yet</span>
          ) : (
            <StatusLabel
              tone={ASSESSMENT_STATUS_TONES[DashboardAudience.Business][roleCandidate.latestAssessmentStatus]}
              label={
                ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][
                  roleCandidate.latestAssessmentStatus
                ]
              }
            />
          )}
        </span>
        {roleCandidate.status === RoleCandidateStatus.Active ? null : (
          <StatusLabel
            tone={ROLE_CANDIDATE_STATUS_TONES[roleCandidate.status]}
            label={ROLE_CANDIDATE_STATUS_LABELS[roleCandidate.status]}
          />
        )}
      </Link>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One tracked person: who they are, their latest assessment, and a line per role candidate. */
export function CandidateRow({ orgSlug, entry }: CandidateRowProps) {
  const { candidate, roleCandidates, latestAssessment } = entry;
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

        <ul aria-label={`${candidate.name}'s roleCandidates`} className="-mx-1.5 flex flex-col gap-0.5">
          {roleCandidates.map((roleCandidate) => (
            <CandidateRoleLine key={roleCandidate.roleCandidateId} orgSlug={orgSlug} roleCandidate={roleCandidate} />
          ))}
        </ul>
      </div>
    </ListBoxRow>
  );
}
