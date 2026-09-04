import { WorkspaceEntryRedirect } from "@/app/org/components/workspace-entry-redirect";

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Bare /org has nothing to show; it only picks where to send the viewer. */
export default function OrgIndexPage() {
  return <WorkspaceEntryRedirect />;
}
