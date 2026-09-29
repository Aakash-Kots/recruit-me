import { WorkspaceEntryRedirect } from "@/app/org/components/workspace-entry-redirect";
import { GITHUB_CONNECT_PARAM } from "@/lib/constants/github-app";
import { toGithubConnectOutcome } from "@/lib/helpers/github-app/to-connect-outcome";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgIndexPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Bare /org has nothing to show; it only picks where to send the viewer. */
export default async function OrgIndexPage({
  searchParams,
}: OrgIndexPageProps) {
  const params = await searchParams;
  const outcome = params[GITHUB_CONNECT_PARAM];

  return (
    <WorkspaceEntryRedirect
      connectOutcome={toGithubConnectOutcome(
        typeof outcome === "string" ? outcome : null,
      )}
    />
  );
}
