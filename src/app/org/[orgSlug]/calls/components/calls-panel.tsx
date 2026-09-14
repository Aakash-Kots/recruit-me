import { CallsListBox } from "@/app/org/[orgSlug]/calls/components/calls-list-box";
import { CallStatus } from "@/lib/enums/calls";
import { PageHeader } from "@/shared-components/page-header";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationCalls } from "@/server/services/calls/list-organization-calls";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Split on status rather than on the clock: a call nobody closed out is still
// something to do, however long ago it was meant to happen.
/** Every call the workspace has on the books, open ones first. */
export async function CallsPanel({ orgSlug }: CallsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const rows = await listOrganizationCalls({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });
  const open = rows.filter((row) => row.call.status === CallStatus.Scheduled);
  const closed = rows
    .filter((row) => row.call.status !== CallStatus.Scheduled)
    .reverse();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Calls" />
      <CallsListBox
        orgSlug={orgSlug}
        openRows={open}
        closedRows={closed}
        now={new Date()}
      />
    </div>
  );
}
