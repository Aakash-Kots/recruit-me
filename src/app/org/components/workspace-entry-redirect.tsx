import { redirect } from "next/navigation";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireUser } from "@/server/auth";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The oldest membership wins rather than the most recent visit: this route has
// no memory, and a stable answer beats a surprising one.
/** Sends the viewer to their first workspace, or to create one. */
export async function WorkspaceEntryRedirect() {
  const user = await requireUser();
  const [firstWorkspace] = await listUserOrganizations({ userId: user.id });

  return redirect(
    firstWorkspace === undefined
      ? AppRoute.OrgNew
      : buildOrgRoute({ slug: firstWorkspace.slug }),
  );
}
