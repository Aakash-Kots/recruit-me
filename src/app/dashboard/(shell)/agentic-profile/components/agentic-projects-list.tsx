"use client";

import { useState } from "react";
import {
  ArrowCounterClockwise,
  Check,
  FolderSimple,
  Prohibit,
} from "@phosphor-icons/react";
import { useNow } from "@/hooks/use-now";
import { AgenticRowMenu } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-row-menu";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { SetAgenticProjectStatus } from "@/lib/schemas";
import type { AgenticProjectSummary } from "@/lib/types/agentic-profile";
import { Button } from "@/shadcn-components/button";
import { ConfirmActionDialog } from "@/shared-components/confirm-action-dialog";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticProjectsListProps = {
  projects: AgenticProjectSummary[];
  onSetStatus: (change: SetAgenticProjectStatus) => void;
};

type ProjectRowProps = {
  project: AgenticProjectSummary;
  now: Date | null;
  onSetStatus: (status: AgenticCaptureProjectStatus) => void;
  onExclude: () => void;
};

type ProjectActivityProps = {
  project: AgenticProjectSummary;
  now: Date | null;
};

type ProjectActionsProps = {
  project: AgenticProjectSummary;
  onSetStatus: (status: AgenticCaptureProjectStatus) => void;
  onExclude: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ProjectActivity({ project, now }: ProjectActivityProps) {
  if (project.status === AgenticCaptureProjectStatus.Excluded) {
    return <>Data was deleted. Future sessions will upload.</>;
  }
  // A pending project's transcripts stay on the machine until Keep.
  if (project.status === AgenticCaptureProjectStatus.Pending) {
    return <>Nothing uploaded yet</>;
  }

  const counts = `${pluralize(project.sessionCount, "session")} · ${pluralize(project.promptCount, "prompt")}`;
  if (project.lastActivityAt === null) return <>{counts}</>;

  return (
    <>
      {counts}
      {" · last active "}
      {now === null ? (
        <LocalDateTime value={project.lastActivityAt} />
      ) : (
        `${formatTimeDistance({ from: project.lastActivityAt, to: now })} ago`
      )}
    </>
  );
}

function ProjectActions({
  project,
  onSetStatus,
  onExclude,
}: ProjectActionsProps) {
  if (project.status === AgenticCaptureProjectStatus.Included) {
    return (
      <AgenticRowMenu
        rowLabel={project.displayName}
        actionLabel="Exclude and delete"
        actionIcon={Prohibit}
        onSelect={onExclude}
      />
    );
  }

  if (project.status === AgenticCaptureProjectStatus.Excluded) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={() => onSetStatus(AgenticCaptureProjectStatus.Included)}
      >
        <ArrowCounterClockwise aria-hidden />
        Include again
      </Button>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={() => onSetStatus(AgenticCaptureProjectStatus.Included)}
      >
        <Check aria-hidden />
        Keep
      </Button>
      <Button
        type="button"
        variant="danger"
        size="sm"
        className="cursor-pointer"
        onClick={onExclude}
      >
        <Prohibit aria-hidden />
        Exclude
      </Button>
    </>
  );
}

function ProjectRow({ project, now, onSetStatus, onExclude }: ProjectRowProps) {
  const isExcluded = project.status === AgenticCaptureProjectStatus.Excluded;

  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className={cn(
            "flex min-w-0 flex-col gap-0.5",
            isExcluded && "opacity-60",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">
              {project.displayName}
            </span>
            {project.status === AgenticCaptureProjectStatus.Pending ? (
              <StatusLabel tone={StatusTone.Amber} label="New — review" />
            ) : null}
          </div>
          <span className="text-muted-foreground truncate font-mono text-xs">
            {project.gitRemote ?? "No git remote"}
          </span>
          <span className="text-muted-foreground truncate text-xs">
            <ProjectActivity project={project} now={now} />
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ProjectActions
            project={project}
            onSetStatus={onSetStatus}
            onExclude={onExclude}
          />
        </div>
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rows arrive sorted pending first; the optimistic owner re-sorts with the same
// comparator, so a kept or excluded row moves where the refresh will put it.
/** Every captured project, pending ones first: Keep and Exclude inline, Exclude in a kept row's menu. */
export function AgenticProjectsList({
  projects,
  onSetStatus,
}: AgenticProjectsListProps) {
  const now = useNow();
  const [projectToExclude, setProjectToExclude] =
    useState<AgenticProjectSummary | null>(null);
  const isExcludingPending =
    projectToExclude?.status === AgenticCaptureProjectStatus.Pending;

  return (
    <ListBox>
      {projects.length === 0 ? (
        <EmptyState
          icon={FolderSimple}
          title="Nothing captured yet"
          description="Use Claude Code in a repository on a connected machine and it shows up here for review."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              now={now}
              onSetStatus={(status) =>
                onSetStatus({ projectId: project.id, status })
              }
              onExclude={() => setProjectToExclude(project)}
            />
          ))}
        </ListBoxRows>
      )}

      <ConfirmActionDialog
        isOpen={projectToExclude !== null}
        title={`Exclude ${projectToExclude?.displayName ?? ""}?`}
        description={
          projectToExclude === null
            ? ""
            : isExcludingPending
              ? `Stop capturing ${projectToExclude.displayName}? Nothing from it was uploaded.`
              : `Delete ${pluralize(projectToExclude.sessionCount, "session")} from ${projectToExclude.displayName} and stop capturing it? Including it again later does not bring them back.`
        }
        cancelLabel="Cancel"
        confirmLabel={isExcludingPending ? "Exclude" : "Exclude and delete"}
        busyConfirmLabel="Excluding…"
        isBusy={false}
        onCancel={() => setProjectToExclude(null)}
        onConfirm={() => {
          if (projectToExclude === null) return;
          setProjectToExclude(null);
          onSetStatus({
            projectId: projectToExclude.id,
            status: AgenticCaptureProjectStatus.Excluded,
          });
        }}
      />
    </ListBox>
  );
}
