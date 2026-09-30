"use client";

import { toast } from "sonner";
import {
  deleteAllAgenticDataAction,
  revokeAgenticDeviceAction,
  setAgenticProjectStatusAction,
} from "@/app/dashboard/actions";
import { AgenticConnectedView } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-connected-view";
import { AgenticOnboarding } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-onboarding";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  AgenticCaptureProjectStatus,
  type AgenticProfileTab,
} from "@/lib/enums/agentic-profile";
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
  initialTab: AgenticProfileTab;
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

// Active devices only: a machine connecting changes the set, which closes the
// connect dialog that was waiting for it.
function toActiveDevicesKey(devices: readonly AgenticDeviceSummary[]): string {
  return devices
    .filter((device) => device.revokedAt === null)
    .map((device) => device.id)
    .join(",");
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One optimistic state for the whole page, because Delete all empties both
// lists at once and sends the page back to onboarding.
/** The page's interactive sections: onboarding until anything is captured, then the tabbed view. */
export function AgenticProfileSections({
  devices: serverDevices,
  projects: serverProjects,
  initialTab,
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

  if (state.devices.length === 0 && state.projects.length === 0) {
    return <AgenticOnboarding />;
  }

  return (
    <AgenticConnectedView
      devices={state.devices}
      projects={state.projects}
      initialTab={initialTab}
      activeDevicesKey={toActiveDevicesKey(state.devices)}
      onRevokeDevice={handleRevokeDevice}
      onSetProjectStatus={handleSetProjectStatus}
      onDeleteAll={handleDeleteAll}
    />
  );
}
