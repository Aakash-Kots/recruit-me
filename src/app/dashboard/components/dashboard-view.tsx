import { redirect } from "next/navigation";
import { ClaimVerdictsCard } from "@/app/dashboard/components/claim-verdicts-card";
import { GithubLinkCard } from "@/app/dashboard/components/github-link-card";
import { IdentityCard } from "@/app/dashboard/components/identity-card";
import { ResumeCard } from "@/app/dashboard/components/resume-card";
import { SearchVisibilityCard } from "@/app/dashboard/components/search-visibility-card";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";
import { findProfileSearchability } from "@/server/services/candidate-profile/find-profile-searchability";
import { findGithubConnection } from "@/server/services/github/find-github-connection";
import { findLatestResume } from "@/server/services/resume/find-latest-resume";
import { findClaimVerdicts } from "@/server/services/verification/find-claim-verdicts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardViewProps = {
  /** Copy carried back on the OAuth redirect, when linking failed. */
  callbackErrorMessage: string | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Reads the session, GitHub connection, and resume, then renders the cards. */
export async function DashboardView({
  callbackErrorMessage,
}: DashboardViewProps) {
  // Repeats the layout's gate so this component is safe on its own, and because
  // getUser is memoized per render the second call costs nothing.
  const user = await getUser();
  if (!user) redirect(AppRoute.Login);

  const [connection, resume, verdicts, isSearchable] = await Promise.all([
    findGithubConnection({ userId: user.id }),
    findLatestResume({ userId: user.id }),
    findClaimVerdicts({ userId: user.id }),
    findProfileSearchability({ userId: user.id }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <IdentityCard name={user.name} email={user.email} />
      <GithubLinkCard
        connection={connection}
        callbackErrorMessage={callbackErrorMessage}
      />
      <ResumeCard resume={resume} />
      <ClaimVerdictsCard verdicts={verdicts} />
      <SearchVisibilityCard isSearchable={isSearchable} />
    </div>
  );
}
