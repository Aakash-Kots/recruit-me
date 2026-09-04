import { OrgEntryFrame } from "@/app/org/components/org-entry-frame";
import { CreateWorkspaceForm } from "@/app/org/new/components/create-workspace-form";
import { requireUser } from "@/server/auth";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access and frames the create-workspace form. */
export async function CreateWorkspacePanel() {
  await requireUser();

  return (
    <OrgEntryFrame
      title="Create a workspace"
      description="A workspace is where your team searches, shortlists, and evaluates candidates together."
    >
      <CreateWorkspaceForm />
    </OrgEntryFrame>
  );
}
