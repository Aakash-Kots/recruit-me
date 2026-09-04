"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SignOut, UserMinus, Warning } from "@phosphor-icons/react";
import {
  changeMemberRole,
  leaveWorkspace,
  removeWorkspaceMember,
} from "@/app/org/[orgSlug]/actions";
import {
  ORGANIZATION_MANAGER_ROLES,
  ORGANIZATION_ROLE_LABELS,
} from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MemberListProps = {
  organizationId: string;
  members: WorkspaceMemberRow[];
  viewerMemberId: string;
  viewerRole: OrganizationRole;
};

type CanManageMemberInput = {
  viewerRole: OrganizationRole;
  viewerMemberId: string;
  member: WorkspaceMemberRow;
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

type RemoveMemberDialogProps = {
  member: WorkspaceMemberRow | null;
  isViewer: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mirrors the server's rules so the controls only appear where they would
// work: managers act on others, and only owners act on owners.
/** Whether the viewer may change or remove this member. */
function canManageMember({
  viewerRole,
  viewerMemberId,
  member,
}: CanManageMemberInput): boolean {
  if (member.memberId === viewerMemberId) return false;
  if (!ORGANIZATION_MANAGER_ROLES.includes(viewerRole)) return false;
  return (
    viewerRole === OrganizationRole.Owner ||
    member.role !== OrganizationRole.Owner
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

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
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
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

      <div className="flex items-center gap-2">
        {isManageable ? (
          <Select
            value={member.role}
            disabled={isBusy}
            onValueChange={(value) => onRoleChange(value as OrganizationRole)}
          >
            <SelectTrigger className="w-32 cursor-pointer" size="sm">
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
        ) : (
          <Badge variant="secondary">{ORGANIZATION_ROLE_LABELS[member.role]}</Badge>
        )}

        {isManageable || isViewer ? (
          <Button
            type="button"
            variant="ghost"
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
    </li>
  );
}

function RemoveMemberDialog({
  member,
  isViewer,
  onCancel,
  onConfirm,
}: RemoveMemberDialogProps) {
  return (
    <Dialog open={member !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isViewer ? "Leave this workspace?" : `Remove ${member?.name}?`}
          </DialogTitle>
          <DialogDescription>
            {isViewer
              ? "You will lose access until someone invites you back."
              : "They will lose access immediately. You can invite them again later."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            onClick={onConfirm}
          >
            {isViewer ? "Leave" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const assignableRoles = toGrantableRoles(viewerRole);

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

    const result = await changeMemberRole({
      organizationId,
      memberId: member.memberId,
      role,
    });
    setBusyMemberId(null);
    if (!result.ok) {
      setMembers(previousMembers);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleConfirmRemove() {
    if (!memberToRemove) return;
    const target = memberToRemove;
    setMemberToRemove(null);
    setErrorMessage(null);

    if (target.memberId === viewerMemberId) {
      setBusyMemberId(target.memberId);
      const result = await leaveWorkspace({ organizationId });
      setBusyMemberId(null);
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      router.replace(AppRoute.OrgRoot);
      router.refresh();
      return;
    }

    const previousMembers = members;
    setMembers(members.filter((entry) => entry.memberId !== target.memberId));

    const result = await removeWorkspaceMember({
      organizationId,
      memberId: target.memberId,
    });
    if (!result.ok) {
      setMembers(previousMembers);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        {errorMessage ? (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <ul className="divide-border divide-y">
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
        </ul>
      </CardContent>

      <RemoveMemberDialog
        member={memberToRemove}
        isViewer={memberToRemove?.memberId === viewerMemberId}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={handleConfirmRemove}
      />
    </Card>
  );
}
