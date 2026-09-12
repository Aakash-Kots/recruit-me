import { create } from "zustand";
import {
  WorkbenchBootstrapStage,
  WorkbenchConnectionStatus,
  WorkbenchPane,
  type WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { reduceWorkbenchBootstrap } from "@/lib/helpers/workbench/reduce-workbench-bootstrap";
import { reduceWorkbenchConnection } from "@/lib/helpers/workbench/reduce-workbench-connection";
import { reduceWorkbenchTabs } from "@/lib/helpers/workbench/reduce-workbench-tabs";
import { reduceWorkbenchTerminal } from "@/lib/helpers/workbench/reduce-workbench-terminal";
import { reduceWorkbenchWorktrees } from "@/lib/helpers/workbench/reduce-workbench-worktrees";
import type {
  WorkbenchBootstrapView,
  WorkbenchConnection,
  WorkbenchDispatch,
  WorkbenchPaneLayout,
  WorkbenchTabsView,
  WorkbenchTerminalView,
  WorkbenchWorktreesView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetSandboxInput = {
  sandboxStatus: WorkbenchSandboxStatus;
  daemonUrl: string | null;
};

type SetPaneOpenInput = {
  pane: WorkbenchPane;
  isOpen: boolean;
};

type WorkbenchStore = {
  connection: WorkbenchConnection;
  bootstrap: WorkbenchBootstrapView;
  worktrees: WorkbenchWorktreesView;
  terminal: WorkbenchTerminalView;
  tabs: WorkbenchTabsView;
  paneLayout: WorkbenchPaneLayout;
  setSandbox: (input: SetSandboxInput) => void;
  dispatch: (action: WorkbenchDispatch) => void;
  setPaneOpen: (input: SetPaneOpenInput) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// The shell mounts a pane only when its flag is set, so this is the single
// source of truth for the layout rather than a mirror of the panels' own state.
/** The workbench's client state: its sandbox connection and which panes are open. */
export const useWorkbenchStore = create<WorkbenchStore>((set) => ({
  connection: {
    sandboxStatus: null,
    daemonUrl: null,
    socketStatus: WorkbenchConnectionStatus.Idle,
    lastErrorMessage: null,
    reconnectAttempt: 0,
  },
  bootstrap: { stage: WorkbenchBootstrapStage.Cloning, detail: null },
  worktrees: { worktrees: [], activeWorktreeId: null, nextPendingWorktreeIndex: 0 },
  terminal: { ptys: {} },
  tabs: { tabsByWorktreeId: {}, activeTabIdByWorktreeId: {} },
  paneLayout: {
    isWorktreeRailOpen: true,
    isTerminalOpen: false,
    isDiffPanelOpen: true,
  },
  // Merged rather than replaced: opening reports the sandbox, the socket
  // reports itself, and neither may clobber the other's half of the slice.
  setSandbox: ({ sandboxStatus, daemonUrl }) =>
    set((state) => ({
      connection: { ...state.connection, sandboxStatus, daemonUrl },
    })),
  // One action, every reducer: each slice sees each transition, so a frame that
  // moves two of them cannot leave them disagreeing.
  dispatch: (action) =>
    set((state) => ({
      connection: reduceWorkbenchConnection(state.connection, action),
      bootstrap: reduceWorkbenchBootstrap(state.bootstrap, action),
      worktrees: reduceWorkbenchWorktrees(state.worktrees, action),
      terminal: reduceWorkbenchTerminal(state.terminal, action),
      tabs: reduceWorkbenchTabs(state.tabs, action),
    })),
  setPaneOpen: ({ pane, isOpen }) =>
    set((state) => {
      switch (pane) {
        case WorkbenchPane.WorktreeRail:
          return { paneLayout: { ...state.paneLayout, isWorktreeRailOpen: isOpen } };
        case WorkbenchPane.Terminal:
          return { paneLayout: { ...state.paneLayout, isTerminalOpen: isOpen } };
        case WorkbenchPane.DiffPanel:
          return { paneLayout: { ...state.paneLayout, isDiffPanelOpen: isOpen } };
      }
    }),
}));
