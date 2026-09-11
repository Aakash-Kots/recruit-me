import type { AssessmentEnvironment, AssessmentStatus } from "@/lib/enums/assessments";
import type { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What a provider hands back once a sandbox is reachable. */
export type SandboxHandle = {
  providerSandboxId: string;
  /** The public origin of the daemon's forwarded port. */
  daemonUrl: string;
};

/** What a provider needs to create a sandbox and start its daemon. */
export type CreateSandboxInput = {
  assessmentId: string;
  sandboxId: string;
  /** Injected into the daemon process only, never into the sandbox image. */
  envs: Record<string, string>;
  timeoutMs: number;
};

/** What a provider needs to extend a running sandbox's life. */
export type RefreshSandboxTimeoutInput = {
  providerSandboxId: string;
  timeoutMs: number;
};

/** What the shell learns from opening a workbench. */
export type OpenWorkbenchResult = {
  sandboxStatus: WorkbenchSandboxStatus;
  daemonUrl: string | null;
};

/** The subset of a live sandbox row the open-plan chooser reads. */
export type LiveSandboxView = {
  status: WorkbenchSandboxStatus;
  providerSandboxId: string | null;
  createdAt: Date;
};

/** What the workbench layout and header render for one assessment. */
export type WorkbenchView = {
  assessmentId: string;
  briefTitle: string;
  status: AssessmentStatus;
  environment: AssessmentEnvironment;
  repository: AssessmentRepositoryView | null;
};

/** The connection slice of the workbench store. */
export type WorkbenchConnection = {
  sandboxStatus: WorkbenchSandboxStatus | null;
  daemonUrl: string | null;
};

/** Which panes are open, written by the panes and read by pane toggles. */
export type WorkbenchPaneLayout = {
  isWorktreeRailOpen: boolean;
  isTerminalOpen: boolean;
  isDiffPanelOpen: boolean;
};

/** Input to the workbench route helper. */
export type BuildWorkbenchRouteInput = {
  assessmentId: string;
};
