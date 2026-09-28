import { redirect } from "next/navigation";
import { GITHUB_CONNECT_PARAM } from "@/lib/constants/github-app";
import type { GithubConnectOutcome } from "@/lib/enums/github-app";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireUserWithIntent } from "@/server/auth";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceEntryRedirectProps = {
  // GitHub's callback cannot name a workspace when the install state is lost,
  // so it lands here and the message rides along to a page that renders it.
  /** Set only when the viewer just came back from a GitHub installation. */
  connectOutcome: GithubConnectOutcome | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The oldest membership wins rather than the most recent visit: this route has
// no memory, and a stable answer beats a surprising one.
/** Sends the viewer to their first workspace, or to create one. */
export async function WorkspaceEntryRedirect({
  connectOutcome,
}: WorkspaceEntryRedirectProps) {
  const { user } = await requireUserWithIntent();
  const [firstWorkspace] = await listUserOrganizations({ userId: user.id });

  if (firstWorkspace === undefined) return redirect(AppRoute.OrgNew);

  if (connectOutcome === null) {
    return redirect(buildOrgRoute({ slug: firstWorkspace.slug }));
  }

  const githubSettings = buildOrgTabRoute({
    slug: firstWorkspace.slug,
    section: OrgSection.Settings,
    tab: OrgSettingsTab.Github,
  });
  return redirect(`${githubSettings}?${GITHUB_CONNECT_PARAM}=${connectOutcome}`);
}
