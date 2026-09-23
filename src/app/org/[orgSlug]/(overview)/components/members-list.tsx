import Link from "next/link";
import {
  ORGANIZATION_ROLE_LABELS,
  OVERVIEW_MEMBERS_LIMIT,
} from "@/lib/constants/organizations";
import { AvatarSize } from "@/lib/enums/avatar";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MembersListProps = {
  orgSlug: string;
  members: WorkspaceMemberRow[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The overview's aside: who is in the workspace and their role, with a way to manage them. */
export function MembersList({ orgSlug, members }: MembersListProps) {
  const visible = members.slice(0, OVERVIEW_MEMBERS_LIMIT);

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Members"
        count={members.length}
        actions={
          <Button asChild variant="ghost" size="sm" className="cursor-pointer">
            <Link
              href={buildOrgTabRoute({
                slug: orgSlug,
                section: OrgSection.Settings,
                tab: OrgSettingsTab.Members,
              })}
            >
              Manage
            </Link>
          </Button>
        }
      />
      <ListBoxRows>
        {visible.map((member) => (
          <ListBoxRow key={member.memberId}>
            <UserAvatar name={member.name} image={member.image} size={AvatarSize.Sm} />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{member.name}</span>
              <span className="text-muted-foreground text-xs">
                {ORGANIZATION_ROLE_LABELS[member.role]}
              </span>
            </div>
          </ListBoxRow>
        ))}
      </ListBoxRows>
      {members.length > visible.length ? (
        <ListBoxFooter>and {members.length - visible.length} more</ListBoxFooter>
      ) : null}
    </ListBox>
  );
}
