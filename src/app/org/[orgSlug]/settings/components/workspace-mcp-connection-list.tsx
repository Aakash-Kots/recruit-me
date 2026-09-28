"use client";

import { useState } from "react";
import { Plugs, Prohibit } from "@phosphor-icons/react";
import { revokeWorkspaceConnectedApp } from "@/app/org/[orgSlug]/actions";
import { ConfirmActionDialog } from "@/app/org/[orgSlug]/settings/components/confirm-action-dialog";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { OAUTH_UNNAMED_CLIENT_LABEL } from "@/lib/constants/workspace-mcp";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { WorkspaceMcpConnection } from "@/lib/types/workspace-mcp";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceMcpConnectionListProps = {
  organizationId: string;
  connections: WorkspaceMcpConnection[];
  viewerUserId: string;
};

type ConnectionRowProps = {
  connection: WorkspaceMcpConnection;
  isViewer: boolean;
  onRevoke: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toClientLabel(connection: WorkspaceMcpConnection): string {
  return connection.clientName ?? OAUTH_UNNAMED_CLIENT_LABEL;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ConnectionRow({ connection, isViewer, onRevoke }: ConnectionRowProps) {
  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="truncate text-sm font-medium">
            {toClientLabel(connection)}
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <UserAvatar
              name={connection.memberName}
              image={connection.memberImage}
              size={AvatarSize.Xs}
            />
            <span className="text-muted-foreground truncate text-xs">
              {connection.memberName}
              {isViewer ? " (you)" : null}
              {" · connected "}
              {formatCalendarDate(connection.connectedAt)}
              {" · "}
              {connection.lastUsedAt === null ? (
                "never used"
              ) : (
                <>
                  last used <LocalDateTime value={connection.lastUsedAt} />
                </>
              )}
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="danger"
          size="sm"
          className="shrink-0 cursor-pointer"
          onClick={onRevoke}
        >
          <Prohibit />
          Revoke
        </Button>
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The MCP hosts connected to this workspace, each with who connected it, when it was last used, and a Revoke button. */
export function WorkspaceMcpConnectionList({
  organizationId,
  connections: serverConnections,
  viewerUserId,
}: WorkspaceMcpConnectionListProps) {
  const { state: connections, commit } =
    useOptimisticAction(serverConnections);
  const [connectionToRevoke, setConnectionToRevoke] =
    useState<WorkspaceMcpConnection | null>(null);

  function handleConfirmRevoke(target: WorkspaceMcpConnection) {
    setConnectionToRevoke(null);
    commit({
      apply: (current) =>
        current.filter((entry) => entry.consentId !== target.consentId),
      action: () =>
        revokeWorkspaceConnectedApp({
          organizationId,
          consentId: target.consentId,
        }),
    });
  }

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title={pluralize(connections.length, "connection")}
      />

      {connections.length === 0 ? (
        <EmptyState
          icon={Plugs}
          title="No connected apps yet"
          description="Run the command above to connect Claude Code to this workspace."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {connections.map((connection) => (
            <ConnectionRow
              key={connection.consentId}
              connection={connection}
              isViewer={connection.userId === viewerUserId}
              onRevoke={() => setConnectionToRevoke(connection)}
            />
          ))}
        </ListBoxRows>
      )}

      <ConfirmActionDialog
        isOpen={connectionToRevoke !== null}
        title={`Revoke ${connectionToRevoke === null ? "" : toClientLabel(connectionToRevoke)}?`}
        description="It loses access to this workspace on its next request. Reconnecting asks for consent again."
        cancelLabel="Cancel"
        confirmLabel="Revoke"
        busyConfirmLabel="Revoking…"
        isBusy={false}
        onCancel={() => setConnectionToRevoke(null)}
        onConfirm={() => {
          if (connectionToRevoke === null) return;
          handleConfirmRevoke(connectionToRevoke);
        }}
      />
    </ListBox>
  );
}
