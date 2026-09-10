import { GithubLinkCard } from "@/app/dashboard/(shell)/github/components/github-link-card";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";
import { requireUser } from "@/server/auth";
import { findGithubConnection } from "@/server/services/github/find-github-connection";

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
      <GithubLinkCard
        connection={connection}
        callbackErrorMessage={resolveOAuthErrorMessage(errorParam)}
      />
    </div>
  );
}
