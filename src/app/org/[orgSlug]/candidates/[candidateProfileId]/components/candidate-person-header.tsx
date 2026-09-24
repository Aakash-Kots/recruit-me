import { GithubLogo } from "@phosphor-icons/react/ssr";
import { CandidateResumeDialog } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-resume-dialog";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/components/issue-assessment-form";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadStatus } from "@/lib/enums/leads";
import { describeCandidateNextStep } from "@/lib/helpers/candidates/describe-candidate-next-step";
import { buildCandidateFacts } from "@/lib/helpers/search/build-candidate-facts";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type {
  CandidatePersonDetail,
  IssueAssessmentLeadOption,
} from "@/lib/types/candidates";
import { PageHeader } from "@/shared-components/page-header";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatePersonHeaderProps = {
  organizationId: string;
  person: CandidatePersonDetail;
  /** Active briefs the viewer may issue; empty for members who cannot issue. */
  issuableBriefs: AssessmentBriefSummary[];
  now: Date;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Issuing needs a live lead to hang the assessment on, so a person whose every
// lead has closed gets no issue button.
/** Who the candidate is, the next thing pending on them, and the resume and issue actions. */
export function CandidatePersonHeader({
  organizationId,
  person,
  issuableBriefs,
  now,
}: CandidatePersonHeaderProps) {
  const { candidate, githubLogin, resume } = person;
  const facts = buildCandidateFacts({
    headline: candidate.headline,
    location: candidate.location,
    yearsExperience: candidate.yearsExperience,
    repositories: person.evidence.repositories,
  });
  const nextStep = describeCandidateNextStep({
    assessment: person.assessments[0] ?? null,
    nextCall: person.nextCall,
    now,
  });
  const issuableLeads: IssueAssessmentLeadOption[] = person.leads
    .filter((lead) => lead.status === LeadStatus.Active)
    .map((lead) => ({ leadId: lead.leadId, roleName: lead.roleName }));

  return (
    <PageHeader
      title={candidate.name}
      leading={
        <UserAvatar name={candidate.name} image={candidate.image} size={AvatarSize.Lg} />
      }
      state={
        nextStep === null ? undefined : (
          <StatusLabel tone={nextStep.tone} label={nextStep.label} />
        )
      }
      meta={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {facts.length === 0 ? null : <span>{facts.join(" · ")}</span>}
          {githubLogin === null ? null : (
            <a
              href={`https://github.com/${githubLogin}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground inline-flex cursor-pointer items-center gap-1 transition-colors"
            >
              <GithubLogo aria-hidden className="size-3.5" />
              {githubLogin}
            </a>
          )}
        </span>
      }
      actions={
        <>
          {resume === null ? null : (
            <CandidateResumeDialog
              organizationId={organizationId}
              candidateProfileId={candidate.candidateProfileId}
              candidateName={candidate.name}
              resume={resume}
            />
          )}
          {issuableBriefs.length === 0 || issuableLeads.length === 0 ? null : (
            <IssueAssessmentForm
              organizationId={organizationId}
              leads={issuableLeads}
              briefs={issuableBriefs}
            />
          )}
        </>
      }
    />
  );
}
