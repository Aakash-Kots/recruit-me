"use client";

import { useState } from "react";
import {
  AppleLogo,
  Desktop,
  LinuxLogo,
  Prohibit,
  WindowsLogo,
} from "@phosphor-icons/react";
import { useNow } from "@/hooks/use-now";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import type { AgenticDeviceSummary } from "@/lib/types/agentic-profile";
import { Button } from "@/shadcn-components/button";
import { ConfirmActionDialog } from "@/shared-components/confirm-action-dialog";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Node's `process.platform` values, as the CLI reports them.
enum DevicePlatform {
  Darwin = "darwin",
  Linux = "linux",
  Windows = "win32",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticDevicesListProps = {
  devices: AgenticDeviceSummary[];
  onRevoke: (deviceId: string) => void;
};

type DeviceRowProps = {
  device: AgenticDeviceSummary;
  now: Date | null;
  onRevoke: () => void;
};

type PlatformIconProps = {
  platform: string;
};

type LastSeenProps = {
  lastSeenAt: Date | null;
  now: Date | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The platform is whatever the CLI reported, so anything unknown is a plain desktop.
function PlatformIcon({ platform }: PlatformIconProps) {
  const className = "text-muted-foreground size-5 shrink-0";
  switch (platform) {
    case DevicePlatform.Darwin:
      return <AppleLogo aria-label="macOS" className={className} />;
    case DevicePlatform.Linux:
      return <LinuxLogo aria-label="Linux" className={className} />;
    case DevicePlatform.Windows:
      return <WindowsLogo aria-label="Windows" className={className} />;
    default:
      return <Desktop aria-label={platform} className={className} />;
  }
}

// Relative once mounted; the absolute time until then, since the server's
// clock is not the reader's.
function LastSeen({ lastSeenAt, now }: LastSeenProps) {
  if (lastSeenAt === null) return <>not seen yet</>;
  if (now === null) {
    return (
      <>
        last seen <LocalDateTime value={lastSeenAt} />
      </>
    );
  }
  return <>last seen {formatTimeDistance({ from: lastSeenAt, to: now })} ago</>;
}

function DeviceRow({ device, now, onRevoke }: DeviceRowProps) {
  const isRevoked = device.revokedAt !== null;

  return (
    <ListBoxRow>
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3",
          isRevoked && "opacity-60",
        )}
      >
        <PlatformIcon platform={device.platform} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">
            {device.hostname}
          </span>
          <span className="text-muted-foreground truncate text-xs">
            connected {formatCalendarDate(device.createdAt)}
            {" · "}
            {device.revokedAt === null ? (
              <LastSeen lastSeenAt={device.lastSeenAt} now={now} />
            ) : (
              <>revoked {formatCalendarDate(device.revokedAt)}</>
            )}
          </span>
        </div>
      </div>

      {isRevoked ? null : (
        <Button
          type="button"
          variant="danger"
          size="sm"
          className="shrink-0 cursor-pointer"
          onClick={onRevoke}
        >
          <Prohibit aria-hidden />
          Revoke
        </Button>
      )}
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Revoked devices stay listed, greyed, so the history of what was connected
// is still there to read.
/** The candidate's connected and revoked machines, each active one with a Revoke button. */
export function AgenticDevicesList({
  devices,
  onRevoke,
}: AgenticDevicesListProps) {
  const now = useNow();
  const [deviceToRevoke, setDeviceToRevoke] =
    useState<AgenticDeviceSummary | null>(null);
  const activeCount = devices.filter(
    (device) => device.revokedAt === null,
  ).length;

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Machines"
        count={activeCount}
      />

      {devices.length === 0 ? (
        <EmptyState
          icon={Desktop}
          title="No machines connected yet"
          description="Generate a command above and run it where you use Claude Code."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {devices.map((device) => (
            <DeviceRow
              key={device.id}
              device={device}
              now={now}
              onRevoke={() => setDeviceToRevoke(device)}
            />
          ))}
        </ListBoxRows>
      )}

      <ConfirmActionDialog
        isOpen={deviceToRevoke !== null}
        title={`Revoke ${deviceToRevoke?.hostname ?? ""}?`}
        description="This machine stops uploading. Data it already uploaded stays until you delete it."
        cancelLabel="Cancel"
        confirmLabel="Revoke"
        busyConfirmLabel="Revoking…"
        isBusy={false}
        onCancel={() => setDeviceToRevoke(null)}
        onConfirm={() => {
          if (deviceToRevoke === null) return;
          setDeviceToRevoke(null);
          onRevoke(deviceToRevoke.id);
        }}
      />
    </ListBox>
  );
}
