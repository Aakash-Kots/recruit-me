import { redirect } from "next/navigation";
import { GithubLinkCard } from "@/app/dashboard/components/github-link-card";
import { IdentityCard } from "@/app/dashboard/components/identity-card";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";
import { findGithubConnection } from "@/server/services/github/find-github-connection";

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

/** Reads the session and GitHub connection, then renders the overview cards. */
export async function DashboardView({
  callbackErrorMessage,
}: DashboardViewProps) {
  // Repeats the layout's gate so this component is safe on its own, and because
  // getUser is memoized per render the second call costs nothing.
  const user = await getUser();
  if (!user) redirect(AppRoute.Login);

  const connection = await findGithubConnection({ userId: user.id });

  return (
    <div className="flex flex-col gap-6">
      <IdentityCard name={user.name} email={user.email} />
      <GithubLinkCard
        connection={connection}
        callbackErrorMessage={callbackErrorMessage}
      />
    </div>
  );
}
