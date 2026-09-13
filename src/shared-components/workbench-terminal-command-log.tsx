"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import { listAssessmentWorkbenchTerminalCommands } from "@/app/dashboard/actions";
import { listWorkspaceWorkbenchTerminalCommands } from "@/app/org/[orgSlug]/actions";
import { DashboardAudience } from "@/lib/enums/assessments";
import { WorkbenchLazyPanelStatus } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { ActionResult } from "@/lib/types/api";
import type { WorkbenchTerminalCommandPage } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchTerminalCommandLogProps =
  | {
      audience: DashboardAudience.Business;
      organizationId: string;
      assessmentId: string;
    }
  | {
      audience: DashboardAudience.Candidate;
      assessmentId: string;
    };

type CommandLogState =
  | { status: WorkbenchLazyPanelStatus.Idle }
  | { status: WorkbenchLazyPanelStatus.Loading }
  | { status: WorkbenchLazyPanelStatus.Failed }
  | {
      status: WorkbenchLazyPanelStatus.Loaded;
      page: WorkbenchTerminalCommandPage;
    };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Click-driven rather than loaded with the page: the log can run to thousands
// of rows and most readers want the timeline above it, not the shell history.
/** A paged table of every terminal command the candidate ran, newest first. */
export function WorkbenchTerminalCommandLog(
  props: WorkbenchTerminalCommandLogProps,
) {
  const [state, setState] = useState<CommandLogState>({
    status: WorkbenchLazyPanelStatus.Idle,
  });

  const fetchPage = (
    page: number,
  ): Promise<ActionResult<WorkbenchTerminalCommandPage>> =>
    props.audience === DashboardAudience.Business
      ? listWorkspaceWorkbenchTerminalCommands({
          organizationId: props.organizationId,
          assessmentId: props.assessmentId,
          page,
        })
      : listAssessmentWorkbenchTerminalCommands({
          assessmentId: props.assessmentId,
          page,
        });

  const handleLoadPage = async (page: number): Promise<void> => {
    setState({ status: WorkbenchLazyPanelStatus.Loading });
    const result = await fetchPage(page);
    setState(
      result.ok
        ? { status: WorkbenchLazyPanelStatus.Loaded, page: result.data }
        : { status: WorkbenchLazyPanelStatus.Failed },
    );
  };

  if (
    state.status === WorkbenchLazyPanelStatus.Idle ||
    state.status === WorkbenchLazyPanelStatus.Failed
  ) {
    const hasFailed = state.status === WorkbenchLazyPanelStatus.Failed;
    return (
      <div className="flex flex-col gap-2">
        {hasFailed ? (
          <p className="text-destructive text-sm">
            Could not load the command log.
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit cursor-pointer"
          onClick={() => handleLoadPage(1)}
        >
          {hasFailed ? "Try again" : "Show commands"}
        </Button>
      </div>
    );
  }

  if (state.status === WorkbenchLazyPanelStatus.Loading) {
    return <p className="text-muted-foreground text-sm">Loading commands…</p>;
  }

  const { page } = state;
  if (page.totalCount === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No terminal commands were run.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Command</TableHead>
            <TableHead className="w-16 text-right">Exit</TableHead>
            <TableHead className="w-24 text-right">Duration</TableHead>
            <TableHead className="w-32">Worktree</TableHead>
            <TableHead className="w-44">When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {page.commands.map((command) => (
            <TableRow key={command.id}>
              <TableCell className="max-w-md">
                <code className="font-mono text-xs break-all whitespace-pre-wrap">
                  {command.command}
                  {command.commandTruncated ? " …" : null}
                </code>
              </TableCell>
              <TableCell className="text-right font-mono text-xs">
                {command.exitCode ?? "—"}
              </TableCell>
              <TableCell className="text-right font-mono text-xs">
                {formatDurationMs(command.durationMs)}
              </TableCell>
              <TableCell className="text-muted-foreground text-xs">
                {command.worktreeName ?? "—"}
              </TableCell>
              <TableCell className="text-muted-foreground font-mono text-xs">
                <LocalDateTime value={command.occurredAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground text-xs">
          {pluralize(page.totalCount, "command")} · page {page.page} of{" "}
          {page.pageCount}
        </span>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            disabled={page.page <= 1}
            onClick={() => handleLoadPage(page.page - 1)}
          >
            <CaretLeft aria-hidden className="size-3.5" />
            Newer
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            disabled={page.page >= page.pageCount}
            onClick={() => handleLoadPage(page.page + 1)}
          >
            Older
            <CaretRight aria-hidden className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
