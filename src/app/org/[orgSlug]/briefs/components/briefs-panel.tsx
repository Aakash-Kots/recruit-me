import { ClipboardText } from "@phosphor-icons/react/ssr";
import { BriefList } from "@/app/org/[orgSlug]/briefs/components/brief-list";
import { CreateBriefForm } from "@/app/org/[orgSlug]/briefs/components/create-brief-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { requireWorkspace } from "@/server/organizations";
import { listBriefs } from "@/server/services/assessment-briefs/list-briefs";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox } from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefsPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The editor is manager-only, so members get the list without a way in rather
// than rows that bounce them back to the workspace root.
/** The workspace's briefs, the issuable ones first, with the way to add another. */
export async function BriefsPanel({ orgSlug }: BriefsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const briefs = await listBriefs({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });
  const canEditBriefs = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const createBriefForm = canEditBriefs ? (
    <CreateBriefForm
      organizationId={workspace.organizationId}
      orgSlug={orgSlug}
    />
  ) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader
        title="Briefs"
        meta={
          canEditBriefs ? undefined : "Only owners and admins can edit briefs."
        }
        actions={createBriefForm}
      />

      {briefs.length === 0 ? (
        <ListBox>
          <EmptyState
            icon={ClipboardText}
            title="No briefs yet"
            description="A brief is the project you ask candidates to build, and the rubric you will score it against. Write one, then send it to a lead."
            action={createBriefForm}
            placement={EmptyStatePlacement.InBox}
          />
        </ListBox>
      ) : (
        <BriefList
          orgSlug={orgSlug}
          briefs={briefs}
          canEditBriefs={canEditBriefs}
        />
      )}
    </div>
  );
}
