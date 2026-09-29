"use client";

import { toast } from "sonner";
import {
  deleteAllAgenticDataAction,
  revokeAgenticDeviceAction,
  setAgenticProjectStatusAction,
} from "@/app/dashboard/actions";
import { AgenticConnectCard } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-connect-card";
import { AgenticDangerZone } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-danger-zone";
import { AgenticDevicesList } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-devices-list";
import { AgenticProjectsList } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-projects-list";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { compareAgenticProjects } from "@/lib/helpers/agentic-profile/compare-agentic-projects";
import type { SetAgenticProjectStatus } from "@/lib/schemas";
import type {
  AgenticDeviceSummary,
  AgenticProjectSummary,
} from "@/lib/types/agentic-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticProfileSectionsProps = {
  devices: AgenticDeviceSummary[];
  projects: AgenticProjectSummary[];
};

type AgenticProfileState = {
  devices: AgenticDeviceSummary[];
  projects: AgenticProjectSummary[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A kept project's backlog is still on the candidate's machine, so nothing fills in until it uploads.
const KEPT_PROJECT_TOAST =
  "Sessions upload from this machine's next Claude Code turn in this project, or run `kismet profile sync`.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Excluding deletes every session, so the optimistic row drops its counts too.
function toProjectWithStatus(
  project: AgenticProjectSummary,
  status: AgenticCaptureProjectStatus,
): AgenticProjectSummary {
  const changed = { ...project, status, statusChangedAt: new Date() };
  return status === AgenticCaptureProjectStatus.Excluded
    ? { ...changed, sessionCount: 0, promptCount: 0, lastActivityAt: null }
    : changed;
}

// Active devices only: a revoke or Delete all changes the set, which remounts
// the connect card back at consent rather than leaving a live command up.
function toConnectCardKey(devices: readonly AgenticDeviceSummary[]): string {
  return devices
    .filter((device) => device.revokedAt === null)
    .map((device) => device.id)
    .join(",");
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One optimistic state for the whole page, because Delete all empties both
// lists at once and the connect card keys off the devices.
/** The page's interactive sections, sharing one optimistic copy of the devices and projects. */
export function AgenticProfileSections({
  devices: serverDevices,
  projects: serverProjects,
}: AgenticProfileSectionsProps) {
  const { state, commit } = useOptimisticAction<AgenticProfileState>({
    devices: serverDevices,
    projects: serverProjects,
  });

  function handleRevokeDevice(deviceId: string) {
    commit({
      apply: (current) => ({
        ...current,
        devices: current.devices.map((device) =>
          device.id === deviceId && device.revokedAt === null
            ? { ...device, revokedAt: new Date() }
            : device,
        ),
      }),
      action: () => revokeAgenticDeviceAction({ deviceId }),
    });
  }

  function handleSetProjectStatus({
    projectId,
    status,
  }: SetAgenticProjectStatus) {
    const isKeepingPending =
      status === AgenticCaptureProjectStatus.Included &&
      state.projects.find((project) => project.id === projectId)?.status ===
        AgenticCaptureProjectStatus.Pending;
    commit({
      apply: (current) => ({
        ...current,
        projects: current.projects
          .map((project) =>
            project.id === projectId
              ? toProjectWithStatus(project, status)
              : project,
          )
          .toSorted(compareAgenticProjects),
      }),
      action: () => setAgenticProjectStatusAction({ projectId, status }),
      onSuccess: isKeepingPending
        ? () => toast.success(KEPT_PROJECT_TOAST)
        : undefined,
    });
  }

  function handleDeleteAll() {
    commit({
      apply: () => ({ devices: [], projects: [] }),
      action: () => deleteAllAgenticDataAction({}),
    });
  }

  const hasData = state.devices.length > 0 || state.projects.length > 0;

  return (
    <>
      <AgenticConnectCard key={toConnectCardKey(state.devices)} />
      <AgenticDevicesList
        devices={state.devices}
        onRevoke={handleRevokeDevice}
      />
      <AgenticProjectsList
        projects={state.projects}
        onSetStatus={handleSetProjectStatus}
      />
      {hasData ? <AgenticDangerZone onDeleteAll={handleDeleteAll} /> : null}
    </>
  );
}
