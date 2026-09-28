"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SignOut, UserMinus, Warning } from "@phosphor-icons/react";
import {
  changeMemberRole,
  leaveWorkspace,
  removeWorkspaceMember,
} from "@/app/org/[orgSlug]/actions";
import { ConfirmActionDialog } from "@/app/org/[orgSlug]/settings/components/confirm-action-dialog";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ORGANIZATION_ROLE_LABELS,
  WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE,
} from "@/lib/constants/organizations";
import { AvatarSize } from "@/lib/enums/avatar";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrganizationRole } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { canManageMember } from "@/lib/helpers/organizations/can-manage-member";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { AlertBanner } from "@/shared-components/alert-banner";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MemberListProps = {
  organizationId: string;
  members: WorkspaceMemberRow[];
  viewerMemberId: string;
  viewerRole: OrganizationRole;
};

type MemberRowProps = {
  member: WorkspaceMemberRow;
  isViewer: boolean;
  isManageable: boolean;
  assignableRoles: OrganizationRole[];
  onRoleChange: (role: OrganizationRole) => void;
  onRemove: () => void;
};

type MemberRoleControlProps = {
  member: WorkspaceMemberRow;
  isManageable: boolean;
  assignableRoles: OrganizationRole[];
  onRoleChange: (role: OrganizationRole) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MemberRoleControl({
  member,
  isManageable,
  assignableRoles,
  onRoleChange,
}: MemberRoleControlProps) {
  if (!isManageable) {
    return (
      <StatusLabel
        tone={StatusTone.Gray}
        label={ORGANIZATION_ROLE_LABELS[member.role]}
      />
    );
  }

  return (
    <Select
      value={member.role}
      onValueChange={(value) => onRoleChange(value as OrganizationRole)}
    >
      <SelectTrigger
        className="w-28 cursor-pointer"
        size="sm"
        aria-label={`Role for ${member.name}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {assignableRoles.map((role) => (
          <SelectItem key={role} value={role} className="cursor-pointer">
            {ORGANIZATION_ROLE_LABELS[role]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MemberRow({
  member,
  isViewer,
  isManageable,
  assignableRoles,
  onRoleChange,
  onRemove,
}: MemberRowProps) {
  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={member.name} image={member.image} size={AvatarSize.Md} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">
              {member.name}
              {isViewer ? (
                <span className="text-muted-foreground font-normal"> (you)</span>
              ) : null}
            </span>
            <span className="text-muted-foreground truncate font-mono text-xs">
              {member.email} · joined {formatCalendarDate(member.joinedAt)}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <MemberRoleControl
            member={member}
            isManageable={isManageable}
            assignableRoles={assignableRoles}
            onRoleChange={onRoleChange}
          />
          {isManageable || isViewer ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              className="cursor-pointer"
              onClick={onRemove}
            >
              {isViewer ? <SignOut /> : <UserMinus />}
              {isViewer ? "Leave" : "Remove"}
            </Button>
          ) : null}
        </div>
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Everyone in the workspace, with role and removal controls where allowed. */
export function MemberList({
  organizationId,
  members: serverMembers,
  viewerMemberId,
  viewerRole,
}: MemberListProps) {
  const router = useRouter();
  const { state: members, commit } = useOptimisticAction(serverMembers);
  const [memberToRemove, setMemberToRemove] =
    useState<WorkspaceMemberRow | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const assignableRoles = toGrantableRoles(viewerRole);
  const isLeaving = memberToRemove?.memberId === viewerMemberId;

  // Moved first and rolled back on failure: the last-owner rule is the only
  // thing likely to refuse, and it reads better as a message than a wait.
  function handleRoleChange(member: WorkspaceMemberRow, role: OrganizationRole) {
    if (role === member.role) return;

    commit({
      apply: (current) =>
        current.map((entry) =>
          entry.memberId === member.memberId ? { ...entry, role } : entry,
        ),
      action: () =>
        changeMemberRole({ organizationId, memberId: member.memberId, role }),
    });
  }

  async function handleConfirmLeave() {
    setIsConfirmBusy(true);
    setErrorMessage(null);

    try {
      const result = await leaveWorkspace({ organizationId });
      if (result.ok) {
        router.replace(AppRoute.OrgRoot);
        router.refresh();
        return;
      }
      setErrorMessage(result.error.message);
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    }
    setIsConfirmBusy(false);
    setMemberToRemove(null);
  }

  function handleConfirmRemove(target: WorkspaceMemberRow) {
    setMemberToRemove(null);
    commit({
      apply: (current) =>
        current.filter((entry) => entry.memberId !== target.memberId),
      action: () =>
        removeWorkspaceMember({ organizationId, memberId: target.memberId }),
    });
  }

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title={pluralize(members.length, "member")}
      />

      {errorMessage ? (
        <div className="border-border border-b px-4 py-3">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      ) : null}

      <ListBoxRows>
        {members.map((member) => (
          <MemberRow
            key={member.memberId}
            member={member}
            isViewer={member.memberId === viewerMemberId}
            isManageable={canManageMember({
              viewerRole,
              viewerMemberId,
              member,
            })}
            assignableRoles={assignableRoles}
            onRoleChange={(role) => handleRoleChange(member, role)}
            onRemove={() => setMemberToRemove(member)}
          />
        ))}
      </ListBoxRows>

      <ConfirmActionDialog
        isOpen={memberToRemove !== null}
        title={isLeaving ? "Leave this workspace?" : `Remove ${memberToRemove?.name}?`}
        description={
          isLeaving
            ? "You will lose access until someone invites you back."
            : "They will lose access immediately. You can invite them again later."
        }
        cancelLabel="Cancel"
        confirmLabel={isLeaving ? "Leave" : "Remove"}
        busyConfirmLabel="Leaving…"
        isBusy={isConfirmBusy}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={() => {
          if (memberToRemove === null) return;
          if (isLeaving) {
            handleConfirmLeave();
            return;
          }
          handleConfirmRemove(memberToRemove);
        }}
      />
    </ListBox>
  );
}
