import { ClaimVerdictsCard } from "@/app/dashboard/(shell)/resume/components/claim-verdicts-card";
import { ResumeCard } from "@/app/dashboard/(shell)/resume/components/resume-card";
import { ResumeRevisionCta } from "@/app/dashboard/(shell)/resume/components/resume-revision-cta";
import { RESUME_PAGE_META } from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { requireUser } from "@/server/auth";
import { findLatestResume } from "@/server/services/resume/find-latest-resume";
import { findClaimVerdicts } from "@/server/services/verification/find-claim-verdicts";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Resume management: the current document plus its claim verification. */
export async function ResumePanel() {
  const user = await requireUser();

  const [resume, verdicts] = await Promise.all([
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
      <ResumeCard resume={resume} />
      {isResumeParsed ? <ResumeRevisionCta /> : null}
      <ClaimVerdictsCard
        verdicts={verdicts}
        isRecheckingClaims={isResumeParsed && resume.claimsExtractedAt === null}
      />
    </div>
  );
}
