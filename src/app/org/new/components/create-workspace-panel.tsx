import { OrgEntryHeading } from "@/app/org/components/org-entry-heading";
import { CreateWorkspaceForm } from "@/app/org/new/components/create-workspace-form";
import { requireUser } from "@/server/auth";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access and frames the create-workspace form. */
export async function CreateWorkspacePanel() {
  await requireUser();

  return (
    <EntryFrame>
      <OrgEntryHeading
        title="Create a workspace"
        description="A workspace is where your team searches, shortlists, and evaluates candidates together."
      />
      <div className="border-border bg-muted/50 dark:bg-card w-full rounded-md border p-4.5">
        <CreateWorkspaceForm />
      </div>
    </EntryFrame>
  );
}
