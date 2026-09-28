import { Kanban, Plus } from "@phosphor-icons/react/ssr";
import { CreateRoleForm } from "@/app/org/[orgSlug]/roles/components/create-role-form";
import { RoleCardGrid } from "@/app/org/[orgSlug]/roles/components/role-card-grid";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { requireWorkspace } from "@/server/organizations";
import { listRoles } from "@/server/services/roles/list-roles";
import { EmptyState } from "@/shared-components/empty-state";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RolesPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's roles as searchable cards, with the way to add another. */
export async function RolesPanel({ orgSlug }: RolesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const roles = await listRoles({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Roles"
        actions={
          <CreateRoleForm
            organizationId={workspace.organizationId}
            orgSlug={orgSlug}
            trigger={
              <GlassIconButton variant={GlassIconButtonVariant.Primary} label="New role">
                <Plus aria-hidden />
              </GlassIconButton>
            }
          />
        }
      />

      {roles.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No roles yet"
          description="A role is one position you are hiring for. Create one, then shortlist people into it from search."
          action={
            <CreateRoleForm
              organizationId={workspace.organizationId}
              orgSlug={orgSlug}
            />
          }
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <RoleCardGrid orgSlug={orgSlug} roles={roles} />
      )}
    </div>
  );
}
