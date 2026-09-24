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
  isBusy: boolean;
  onRoleChange: (role: OrganizationRole) => void;
  onRemove: () => void;
};

type MemberRoleControlProps = {
  member: WorkspaceMemberRow;
  isManageable: boolean;
  assignableRoles: OrganizationRole[];
  isBusy: boolean;
  onRoleChange: (role: OrganizationRole) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MemberRoleControl({
  member,
  isManageable,
  assignableRoles,
  isBusy,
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
      disabled={isBusy}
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
  isBusy,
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
            isBusy={isBusy}
            onRoleChange={onRoleChange}
          />
          {isManageable || isViewer ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              className="cursor-pointer"
              disabled={isBusy}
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
  members: initialMembers,
  viewerMemberId,
  viewerRole,
}: MemberListProps) {
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] =
    useState<WorkspaceMemberRow | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const assignableRoles = toGrantableRoles(viewerRole);
  const isLeaving = memberToRemove?.memberId === viewerMemberId;

  async function handleRoleChange(
    member: WorkspaceMemberRow,
    role: OrganizationRole,
  ) {
    if (role === member.role) return;

    // Moved first and rolled back on failure: the last-owner rule is the only
    // thing likely to refuse, and it reads better as a message than a wait.
    const previousMembers = members;
    setMembers(
      members.map((entry) =>
        entry.memberId === member.memberId ? { ...entry, role } : entry,
      ),
    );
    setBusyMemberId(member.memberId);
    setErrorMessage(null);

    // A dropped connection rejects instead of returning a failed result, so
    // both paths roll back.
    try {
      const result = await changeMemberRole({
        organizationId,
        memberId: member.memberId,
        role,
      });
      if (!result.ok) {
        setMembers(previousMembers);
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setMembers(previousMembers);
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setBusyMemberId(null);
    }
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

  async function handleConfirmRemove(target: WorkspaceMemberRow) {
    const previousMembers = members;
    setMembers(members.filter((entry) => entry.memberId !== target.memberId));
    setIsConfirmBusy(true);
    setErrorMessage(null);

    try {
      const result = await removeWorkspaceMember({
        organizationId,
        memberId: target.memberId,
      });
      if (result.ok) {
        router.refresh();
      } else {
        setMembers(previousMembers);
        setErrorMessage(result.error.message);
      }
    } catch {
      setMembers(previousMembers);
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsConfirmBusy(false);
      setMemberToRemove(null);
    }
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
            isBusy={busyMemberId === member.memberId}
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
        busyConfirmLabel={isLeaving ? "Leaving…" : "Removing…"}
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
