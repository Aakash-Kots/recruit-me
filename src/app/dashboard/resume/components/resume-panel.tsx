import { ClaimVerdictsCard } from "@/app/dashboard/resume/components/claim-verdicts-card";
import { ResumeCard } from "@/app/dashboard/resume/components/resume-card";
import { requireUser } from "@/server/auth";
import { findLatestResume } from "@/server/services/resume/find-latest-resume";
import { findClaimVerdicts } from "@/server/services/verification/find-claim-verdicts";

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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <ResumeCard resume={resume} />
      <ClaimVerdictsCard verdicts={verdicts} />
    </div>
  );
}
