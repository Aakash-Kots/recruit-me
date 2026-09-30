import { ClaimVerdictsCard } from "@/app/dashboard/(shell)/resume/components/claim-verdicts-card";
import { ProfileHeader } from "@/app/dashboard/(shell)/resume/components/profile-header";
import { ResumeCard } from "@/app/dashboard/(shell)/resume/components/resume-card";
import { ResumeRevisionCta } from "@/app/dashboard/(shell)/resume/components/resume-revision-cta";
import { RESUME_PAGE_META } from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { requireUser } from "@/server/auth";
import { findCandidateProfileDetails } from "@/server/services/candidate-profile/find-candidate-profile-details";
import { findLatestResume } from "@/server/services/resume/find-latest-resume";
import { findClaimVerdicts } from "@/server/services/verification/find-claim-verdicts";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The hand-entered details live here because they head the revised resume.
/** Resume management: the candidate's details, the current document, and its claim verification. */
export async function ResumePanel() {
  const user = await requireUser();

  const [details, resume, verdicts] = await Promise.all([
    findCandidateProfileDetails({ userId: user.id }),
    findLatestResume({ userId: user.id }),
    findClaimVerdicts({ userId: user.id }),
  ]);

  const isResumeParsed = resume?.parseStatus === ResumeParseStatus.Parsed;

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Resume"
        meta={RESUME_PAGE_META}
      />
      <ProfileHeader name={user.name} email={user.email} details={details} />
      <ResumeCard resume={resume} />
      {isResumeParsed ? <ResumeRevisionCta /> : null}
      <ClaimVerdictsCard
        verdicts={verdicts}
        isRecheckingClaims={isResumeParsed && resume.claimsExtractedAt === null}
      />
    </div>
  );
}
