"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LinkSimple, Prohibit, Warning } from "@phosphor-icons/react";
import {
  createWorkspaceJoinLink,
  revokeWorkspaceJoinLink,
} from "@/app/org/[orgSlug]/actions";
import { ConfirmActionDialog } from "@/app/org/[orgSlug]/settings/components/confirm-action-dialog";
import {
  ORGANIZATION_JOIN_LINK_ROLES,
  ORGANIZATION_ROLE_LABELS,
  WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE,
} from "@/lib/constants/organizations";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrganizationRole } from "@/lib/enums/organizations";
import { StatusTone } from "@/lib/enums/status";
import { describeJoinLinkUsage } from "@/lib/helpers/organizations/describe-join-link-usage";
import { buildOrgJoinRoute } from "@/lib/helpers/routes/build-org-route";
import type { JoinLinkSummary } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { AlertBanner } from "@/shared-components/alert-banner";
import { CopyLinkButton } from "@/shared-components/copy-link-button";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JoinLinksManagerProps = {
  organizationId: string;
  joinLinks: JoinLinkSummary[];
};

type ExpiryOption = {
  label: string;
  seconds: number;
};

type CreateJoinLinkFormProps = {
  role: OrganizationRole;
  expirySeconds: number;
  isCreating: boolean;
  onRoleChange: (role: OrganizationRole) => void;
  onExpiryChange: (seconds: number) => void;
  onCreate: () => void;
};

type JoinLinkRowProps = {
  joinLink: JoinLinkSummary;
  onRevoke: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The lifetimes a link can be minted with, shortest first. */
const EXPIRY_OPTIONS: readonly ExpiryOption[] = [
  { label: "1 day", seconds: 86_400 },
  { label: "7 days", seconds: 604_800 },
  { label: "30 days", seconds: 2_592_000 },
];

const DEFAULT_EXPIRY_SECONDS = 604_800;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CreateJoinLinkForm({
  role,
  expirySeconds,
  isCreating,
  onRoleChange,
  onExpiryChange,
  onCreate,
}: CreateJoinLinkFormProps) {
  return (
    <div className="border-border flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-end">
      <div className="flex flex-col gap-1.5 sm:w-36">
        <Label htmlFor="join-link-role">Joins as</Label>
        <Select
          value={role}
          onValueChange={(value) => onRoleChange(value as OrganizationRole)}
        >
          <SelectTrigger id="join-link-role" className="w-full cursor-pointer">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ORGANIZATION_JOIN_LINK_ROLES.map((entry) => (
              <SelectItem key={entry} value={entry} className="cursor-pointer">
                {ORGANIZATION_ROLE_LABELS[entry]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5 sm:w-36">
        <Label htmlFor="join-link-expiry">Expires in</Label>
        <Select
          value={String(expirySeconds)}
          onValueChange={(value) => onExpiryChange(Number(value))}
        >
          <SelectTrigger id="join-link-expiry" className="w-full cursor-pointer">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXPIRY_OPTIONS.map((option) => (
              <SelectItem
                key={option.seconds}
                value={String(option.seconds)}
                className="cursor-pointer"
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        className="cursor-pointer"
        disabled={isCreating}
        onClick={onCreate}
      >
        <LinkSimple />
        {isCreating ? "Creating…" : "Create link"}
      </Button>
    </div>
  );
}

function JoinLinkRow({ joinLink, onRevoke }: JoinLinkRowProps) {
  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">
            Joins as {ORGANIZATION_ROLE_LABELS[joinLink.role].toLowerCase()}
          </span>
          <span className="text-muted-foreground text-xs">
            {describeJoinLinkUsage(joinLink)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CopyLinkButton
            path={buildOrgJoinRoute({ token: joinLink.token })}
            label="Copy link"
          />
          <Button
            type="button"
            variant="danger"
            size="sm"
            className="cursor-pointer"
            onClick={onRevoke}
          >
            <Prohibit />
            Revoke
          </Button>
        </div>
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Mints, lists, and revokes the workspace's open join links. */
export function JoinLinksManager({
  organizationId,
  joinLinks: initialJoinLinks,
}: JoinLinksManagerProps) {
  const router = useRouter();
  const [joinLinks, setJoinLinks] = useState(initialJoinLinks);
  const [role, setRole] = useState<OrganizationRole>(OrganizationRole.Member);
  const [expirySeconds, setExpirySeconds] = useState(DEFAULT_EXPIRY_SECONDS);
  const [linkToRevoke, setLinkToRevoke] = useState<JoinLinkSummary | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  async function handleCreateJoinLink() {
    setIsCreating(true);
    setErrorMessage(null);

    try {
      const result = await createWorkspaceJoinLink({
        organizationId,
        role,
        expiresInSeconds: expirySeconds,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      setJoinLinks([result.data, ...joinLinks]);
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsCreating(false);
    }
  }

  async function handleConfirmRevoke(target: JoinLinkSummary) {
    const previousJoinLinks = joinLinks;
    setJoinLinks(joinLinks.filter((entry) => entry.id !== target.id));
    setIsRevoking(true);
    setErrorMessage(null);

    // A dropped connection rejects instead of returning a failed result, so
    // both paths roll back.
    try {
      const result = await revokeWorkspaceJoinLink({
        organizationId,
        joinLinkId: target.id,
      });
      if (result.ok) {
        router.refresh();
      } else {
        setJoinLinks(previousJoinLinks);
        setErrorMessage(result.error.message);
      }
    } catch {
      setJoinLinks(previousJoinLinks);
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsRevoking(false);
      setLinkToRevoke(null);
    }
  }

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex min-w-0 flex-col py-1">
          <h2 className="text-sm font-semibold">Join links</h2>
          <p className="text-muted-foreground text-xs">
            Anyone signed in with the link can join, so share it only where the
            whole audience belongs here.
          </p>
        </div>
      </ListBoxHeader>

      <CreateJoinLinkForm
        role={role}
        expirySeconds={expirySeconds}
        isCreating={isCreating}
        onRoleChange={setRole}
        onExpiryChange={setExpirySeconds}
        onCreate={handleCreateJoinLink}
      />

      {errorMessage ? (
        <div className="border-border border-b px-4 py-3">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      ) : null}

      <ListBoxRows>
        {joinLinks.length === 0 ? (
          <ListBoxRow>
            <p className="text-muted-foreground text-sm">No join links</p>
          </ListBoxRow>
        ) : (
          joinLinks.map((joinLink) => (
            <JoinLinkRow
              key={joinLink.id}
              joinLink={joinLink}
              onRevoke={() => setLinkToRevoke(joinLink)}
            />
          ))
        )}
      </ListBoxRows>

      <ConfirmActionDialog
        isOpen={linkToRevoke !== null}
        title="Revoke this link?"
        description="Anyone who has not used it yet will be turned away. People who already joined keep their access."
        cancelLabel="Keep it"
        confirmLabel="Revoke"
        busyConfirmLabel="Revoking…"
        isBusy={isRevoking}
        onCancel={() => setLinkToRevoke(null)}
        onConfirm={() => {
          if (linkToRevoke !== null) handleConfirmRevoke(linkToRevoke);
        }}
      />
    </ListBox>
  );
}
