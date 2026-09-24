import { Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreateRoleForm } from "@/app/org/[orgSlug]/roles/components/create-role-form";
import { OVERVIEW_OPEN_ROLES_LIMIT } from "@/lib/constants/organizations";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus } from "@/lib/enums/roles";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenRolesBoxProps = {
  organizationId: string;
  orgSlug: string;
  /** Every role in the workspace, newest first; closed ones are dropped here. */
  roles: RoleSummary[];
};

type OpenRoleRowProps = {
  orgSlug: string;
  role: RoleSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OpenRoleRow({ orgSlug, role }: OpenRoleRowProps) {
  return (
    <ListBoxRow isInteractive>
      <Kanban aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <Link
        href={buildOrgRoleRoute({ slug: orgSlug, roleId: role.id })}
        className="hover:text-primary focus-visible:ring-ring/50 min-w-0 flex-1 cursor-pointer truncate rounded-sm font-semibold outline-none focus-visible:ring-[3px]"
      >
        {role.name}
      </Link>
      <span className="text-muted-foreground shrink-0 text-xs">
        {pluralize(role.activeLeadCount, "active lead")} ·{" "}
        {pluralize(role.stageCount, "stage")}
      </span>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's most recent open roles, with a way through to all of them. */
export function OpenRolesBox({
  organizationId,
  orgSlug,
  roles,
}: OpenRolesBoxProps) {
  const open = roles.filter(
    (role) => role.status === RoleStatus.Open,
  );

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Open roles"
        count={open.length}
        actions={
          <Button asChild variant="ghost" size="sm" className="cursor-pointer">
            <Link href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles })}>
              View all
            </Link>
          </Button>
        }
      />

      {open.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No open roles"
          description="A role is one position you are hiring for. Start one to move candidates through its hiring pipeline."
          action={
            <CreateRoleForm organizationId={organizationId} orgSlug={orgSlug} />
          }
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {open.slice(0, OVERVIEW_OPEN_ROLES_LIMIT).map((role) => (
            <OpenRoleRow key={role.id} orgSlug={orgSlug} role={role} />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}
