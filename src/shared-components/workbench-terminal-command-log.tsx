"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import { listAssessmentWorkbenchTerminalCommands } from "@/app/dashboard/actions";
import { listWorkspaceWorkbenchTerminalCommands } from "@/app/org/[orgSlug]/actions";
import { DashboardAudience } from "@/lib/enums/assessments";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import { WorkbenchLazyPanelStatus } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { ActionResult } from "@/lib/types/api";
import type {
  WorkbenchTerminalCommandPage,
  WorkbenchTerminalCommandView,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { Skeleton } from "@/shadcn-components/skeleton";
import { LocalDateTime } from "@/shared-components/local-date-time";
import {
  TerminalLogBox,
  TerminalLogLine,
} from "@/shared-components/terminal-log-box";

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
  | {
      status: WorkbenchLazyPanelStatus.Loading;
      /** How many lines the box held before, so it keeps its height while loading. */
      lineCount: number;
    }
  | { status: WorkbenchLazyPanelStatus.Failed }
  | {
      status: WorkbenchLazyPanelStatus.Loaded;
      page: WorkbenchTerminalCommandPage;
    };

type CommandPagerProps = {
  page: WorkbenchTerminalCommandPage;
  onLoadPage: (page: number) => void;
};

type CommandLineProps = {
  command: WorkbenchTerminalCommandView;
};

type SkeletonLinesProps = {
  lineCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIRST_LOAD_SKELETON_LINE_COUNT = 5;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CommandPager({ page, onLoadPage }: CommandPagerProps) {
  return (
    <span className="flex items-center gap-2">
      <span>
        {pluralize(page.totalCount, "command")} · page {page.page} of{" "}
        {page.pageCount}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="cursor-pointer"
        disabled={page.page <= 1}
        onClick={() => onLoadPage(page.page - 1)}
      >
        <CaretLeft aria-hidden />
        Newer
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="cursor-pointer"
        disabled={page.page >= page.pageCount}
        onClick={() => onLoadPage(page.page + 1)}
      >
        Older
        <CaretRight aria-hidden />
      </Button>
    </span>
  );
}

function CommandLine({ command }: CommandLineProps) {
  const hasFailed = command.exitCode !== null && command.exitCode !== 0;

  return (
    <TerminalLogLine
      timestamp={<LocalDateTime value={command.occurredAt} />}
      kind={command.worktreeName ?? "—"}
      kindTone={TerminalLogKindTone.Muted}
    >
      <span className="flex gap-3">
        <code>
          $ {command.command}
          {command.commandTruncated ? " …" : null}
        </code>
        <span className={cn(hasFailed ? "text-destructive" : "text-muted-foreground")}>
          exit {command.exitCode ?? "—"}
        </span>
        <span className="text-muted-foreground">
          {formatDurationMs(command.durationMs)}
        </span>
      </span>
    </TerminalLogLine>
  );
}

function SkeletonLines({ lineCount }: SkeletonLinesProps) {
  return Array.from({ length: lineCount }, (_, index) => (
    <li key={index} aria-hidden className="flex h-7 items-center">
      <Skeleton className="h-2.5 w-96 max-w-full rounded-sm motion-reduce:animate-none" />
    </li>
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Click-driven rather than loaded with the page: the log can run to thousands
// of rows and most readers want the timeline above it, not the shell history.
/** A paged log of every terminal command the candidate ran, newest first. */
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
    setState({
      status: WorkbenchLazyPanelStatus.Loading,
      lineCount:
        state.status === WorkbenchLazyPanelStatus.Loaded
          ? Math.max(state.page.commands.length, 1)
          : FIRST_LOAD_SKELETON_LINE_COUNT,
    });
    // A dropped connection rejects rather than returning a failed result.
    try {
      const result = await fetchPage(page);
      setState(
        result.ok
          ? { status: WorkbenchLazyPanelStatus.Loaded, page: result.data }
          : { status: WorkbenchLazyPanelStatus.Failed },
      );
    } catch {
      setState({ status: WorkbenchLazyPanelStatus.Failed });
    }
  };

  switch (state.status) {
    case WorkbenchLazyPanelStatus.Idle:
      return (
        <TerminalLogBox title="Terminal commands">
          <li className="font-sans">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => handleLoadPage(1)}
            >
              Show commands
            </Button>
          </li>
        </TerminalLogBox>
      );

    case WorkbenchLazyPanelStatus.Failed:
      return (
        <TerminalLogBox title="Terminal commands">
          <li role="alert" className="text-destructive">
            Could not load the command log.
          </li>
          <li className="pt-1 font-sans">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => handleLoadPage(1)}
            >
              Try again
            </Button>
          </li>
        </TerminalLogBox>
      );

    case WorkbenchLazyPanelStatus.Loading:
      return (
        <TerminalLogBox title="Terminal commands" headerAside="Loading commands…">
          <SkeletonLines lineCount={state.lineCount} />
        </TerminalLogBox>
      );

    case WorkbenchLazyPanelStatus.Loaded:
      return (
        <TerminalLogBox
          title="Terminal commands"
          headerAside={
            state.page.totalCount === 0 ? undefined : (
              <CommandPager page={state.page} onLoadPage={handleLoadPage} />
            )
          }
        >
          {state.page.totalCount === 0 ? (
            <li className="text-muted-foreground">
              No terminal commands were run.
            </li>
          ) : (
            state.page.commands.map((command) => (
              <CommandLine key={command.id} command={command} />
            ))
          )}
        </TerminalLogBox>
      );
  }
}
