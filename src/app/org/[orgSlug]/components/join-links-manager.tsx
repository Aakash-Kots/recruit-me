"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LinkSimple, Prohibit, Warning } from "@phosphor-icons/react";
import {
  createWorkspaceJoinLink,
  revokeWorkspaceJoinLink,
} from "@/app/org/[orgSlug]/actions";
import {
  ORGANIZATION_JOIN_LINK_ROLES,
  ORGANIZATION_ROLE_LABELS,
} from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { buildOrgJoinRoute } from "@/lib/helpers/routes/build-org-route";
import type { JoinLinkSummary } from "@/lib/types/organizations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { CopyLinkButton } from "@/shared-components/copy-link-button";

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

type JoinLinkRowProps = {
  joinLink: JoinLinkSummary;
  onRevoke: () => void;
};

type RevokeJoinLinkDialogProps = {
  joinLink: JoinLinkSummary | null;
  onCancel: () => void;
  onConfirm: () => void;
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

function JoinLinkRow({ joinLink, onRevoke }: JoinLinkRowProps) {
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">
          Joins as {ORGANIZATION_ROLE_LABELS[joinLink.role].toLowerCase()}
        </span>
        <span className="text-muted-foreground text-xs">
          Used {joinLink.useCount} time{joinLink.useCount === 1 ? "" : "s"}
          {joinLink.expiresAt
            ? ` · expires ${formatCalendarDate(joinLink.expiresAt)}`
            : ""}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <CopyLinkButton
          path={buildOrgJoinRoute({ token: joinLink.token })}
          label="Copy link"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={onRevoke}
        >
          <Prohibit />
          Revoke
        </Button>
      </div>
    </li>
  );
}

function RevokeJoinLinkDialog({
  joinLink,
  onCancel,
  onConfirm,
}: RevokeJoinLinkDialogProps) {
  return (
    <Dialog open={joinLink !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke this link?</DialogTitle>
          <DialogDescription>
            Anyone who has not used it yet will be turned away. People who
            already joined keep their access.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            onClick={onConfirm}
          >
            Revoke
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  async function handleCreate() {
    setIsCreating(true);
    setErrorMessage(null);

    const result = await createWorkspaceJoinLink({
      organizationId,
      role,
      expiresInSeconds: expirySeconds,
    });
    setIsCreating(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setJoinLinks([result.data, ...joinLinks]);
    router.refresh();
  }

  async function handleConfirmRevoke() {
    if (!linkToRevoke) return;
    const target = linkToRevoke;
    setLinkToRevoke(null);
    setErrorMessage(null);

    const previousJoinLinks = joinLinks;
    setJoinLinks(joinLinks.filter((entry) => entry.id !== target.id));

    const result = await revokeWorkspaceJoinLink({
      organizationId,
      joinLinkId: target.id,
    });
    if (!result.ok) {
      setJoinLinks(previousJoinLinks);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Join links</CardTitle>
        <CardDescription>
          Anyone signed in with the link can join, so share it only where the
          whole audience belongs here.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="join-link-role">Joins as</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as OrganizationRole)}
            >
              <SelectTrigger id="join-link-role" className="cursor-pointer">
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
          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="join-link-expiry">Expires in</Label>
            <Select
              value={String(expirySeconds)}
              onValueChange={(value) => setExpirySeconds(Number(value))}
            >
              <SelectTrigger id="join-link-expiry" className="cursor-pointer">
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
            onClick={handleCreate}
          >
            <LinkSimple />
            {isCreating ? "Creating…" : "Create link"}
          </Button>
        </div>

        {errorMessage ? (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {joinLinks.length > 0 ? (
          <ul className="divide-border divide-y border-t">
            {joinLinks.map((joinLink) => (
              <JoinLinkRow
                key={joinLink.id}
                joinLink={joinLink}
                onRevoke={() => setLinkToRevoke(joinLink)}
              />
            ))}
          </ul>
        ) : null}
      </CardContent>

      <RevokeJoinLinkDialog
        joinLink={linkToRevoke}
        onCancel={() => setLinkToRevoke(null)}
        onConfirm={handleConfirmRevoke}
      />
    </Card>
  );
}
