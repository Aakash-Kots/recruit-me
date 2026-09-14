"use client";

import { Browser } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { AssessmentSessionEventKind, PreviewBindScope } from "@/lib/enums/workbench";
import { toPreviewOrigin } from "@/lib/helpers/workbench/to-preview-origin";
import type { ListeningPort } from "@/lib/schemas";
import type { TrackWorkbenchEvent } from "@/lib/types/workbench";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { useTelemetry } from "@/hooks/use-telemetry";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PreviewMenuItemProps = {
  port: ListeningPort;
  originTemplate: string;
  worktreeName: string | null;
  onOpen: (port: number) => void;
};

type TrackOpenInput = {
  track: TrackWorkbenchEvent;
  activeWorktreeId: string | null;
  port: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The port is what the candidate typed, so it leads; the process and worktree
// only disambiguate when several servers run at once.
function toPortLabel(port: ListeningPort, worktreeName: string | null): string {
  return [`:${port.port}`, port.processName, worktreeName]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

// The event names the active worktree, not the port's own: it records the tab
// the candidate opened the preview from, which the port may not belong to.
function trackOpen({ track, activeWorktreeId, port }: TrackOpenInput): void {
  track({
    kind: AssessmentSessionEventKind.PreviewOpened,
    worktreeId: activeWorktreeId,
    agentSessionId: null,
    payload: { port },
  });
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A loopback server is not forwarded, so its item is inert with the one-line fix
// rather than a dead link the candidate would click and blame the sandbox for.
function PreviewMenuItem({
  port,
  originTemplate,
  worktreeName,
  onOpen,
}: PreviewMenuItemProps) {
  const label = toPortLabel(port, worktreeName);

  if (port.bindScope === PreviewBindScope.Loopback) {
    return (
      <DropdownMenuItem disabled className="flex-col items-start gap-0.5">
        <span className="font-mono text-xs">{label}</span>
        <span className="text-muted-foreground text-xs">
          Listening on localhost only. Restart it with{" "}
          <code>--host 0.0.0.0</code>.
        </span>
      </DropdownMenuItem>
    );
  }

  const origin = toPreviewOrigin({ template: originTemplate, port: port.port });
  return (
    <DropdownMenuItem asChild className="cursor-pointer font-mono text-xs">
      <a
        href={origin}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onOpen(port.port)}
        onAuxClick={() => onOpen(port.port)}
      >
        {label}
      </a>
    </DropdownMenuItem>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Hidden until the mint hands over a template: without one there is no origin to
// link, and an empty trigger would only invite a click that does nothing.
/** The header's Preview menu: open a dev server running in the sandbox in a new tab. */
export function WorkbenchPreviewMenu() {
  const preview = useWorkbenchStore((state) => state.preview);
  const worktrees = useWorkbenchStore((state) => state.worktrees.worktrees);
  const activeWorktreeId = useWorkbenchStore(
    (state) => state.worktrees.activeWorktreeId,
  );
  const track = useTelemetry();

  const worktreeNameById = useMemo(() => {
    const byId = new Map<string, string>();
    for (const worktree of worktrees) byId.set(worktree.id, worktree.name);
    return byId;
  }, [worktrees]);

  const sortedPorts = useMemo(
    () => [...preview.ports].sort((left, right) => left.port - right.port),
    [preview.ports],
  );

  // Monotonic on purpose: a port stays announced for the tab's life, so the
  // daemon republishing its list on every reconnect never re-nudges.
  const announcedPorts = useRef<Set<number>>(new Set());
  const originTemplate = preview.originTemplate;

  useEffect(() => {
    if (originTemplate === null) return;
    for (const port of preview.ports) {
      if (announcedPorts.current.has(port.port)) continue;
      announcedPorts.current.add(port.port);
      // A loopback server has no reachable origin, so it is tracked as announced
      // but never toasted with an Open that could not resolve.
      if (port.bindScope !== PreviewBindScope.AllInterfaces) continue;

      const origin = toPreviewOrigin({ template: originTemplate, port: port.port });
      toast(`Your app is running on port ${port.port}`, {
        action: {
          label: "Open",
          onClick: () => {
            trackOpen({ track, activeWorktreeId, port: port.port });
            window.open(origin, "_blank", "noopener,noreferrer");
          },
        },
      });
    }
  }, [preview.ports, originTemplate, track, activeWorktreeId]);

  if (originTemplate === null) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Open a running server's preview"
          className="h-7 cursor-pointer gap-1.5 px-2 text-xs"
        >
          <Browser aria-hidden className="size-3.5" />
          Preview
          {sortedPorts.length > 0 ? (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {sortedPorts.length}
            </Badge>
          ) : null}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="center" className="w-72">
        {sortedPorts.length === 0 ? (
          <DropdownMenuItem disabled className="text-muted-foreground text-xs">
            Nothing is running yet. Start your app in the terminal, for example{" "}
            <code>bun dev</code>.
          </DropdownMenuItem>
        ) : (
          sortedPorts.map((port) => (
            <PreviewMenuItem
              key={port.port}
              port={port}
              originTemplate={originTemplate}
              worktreeName={
                port.worktreeId === null
                  ? null
                  : (worktreeNameById.get(port.worktreeId) ?? null)
              }
              onOpen={(opened) =>
                trackOpen({ track, activeWorktreeId, port: opened })
              }
            />
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
