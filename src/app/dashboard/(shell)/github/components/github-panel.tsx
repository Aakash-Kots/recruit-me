import { GithubLinkCard } from "@/app/dashboard/(shell)/github/components/github-link-card";
import { GithubLinkState } from "@/lib/enums/github";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";
import { requireUser } from "@/server/auth";
import { findGithubConnection } from "@/server/services/github/find-github-connection";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubPanelProps = {
  /** The raw OAuth `?error=` param, surfaced where the connect button lives. */
  errorParam: string | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** GitHub management: the connection state and the link/repair control. */
export async function GithubPanel({ errorParam }: GithubPanelProps) {
  const user = await requireUser();

  const connection = await findGithubConnection({ userId: user.id });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="GitHub"
        meta={
          connection.state === GithubLinkState.Linked
            ? "Your public repositories and commits feed your profile."
            : "Connect GitHub to build evidence from what you shipped."
        }
      />
      <GithubLinkCard
        connection={connection}
        callbackErrorMessage={resolveOAuthErrorMessage(errorParam)}
      />
    </div>
  );
}
