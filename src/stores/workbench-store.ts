import { create } from "zustand";
import { WorkbenchPane } from "@/lib/enums/workbench";
import type {
  WorkbenchConnection,
  WorkbenchPaneLayout,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetPaneOpenInput = {
  pane: WorkbenchPane;
  isOpen: boolean;
};

type WorkbenchStore = {
  connection: WorkbenchConnection;
  paneLayout: WorkbenchPaneLayout;
  setConnection: (connection: WorkbenchConnection) => void;
  setPaneOpen: (input: SetPaneOpenInput) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// The shell mounts a pane only when its flag is set, so this is the single
// source of truth for the layout rather than a mirror of the panels' own state.
/** The workbench's client state: its sandbox connection and which panes are open. */
export const useWorkbenchStore = create<WorkbenchStore>((set) => ({
  connection: { sandboxStatus: null, daemonUrl: null },
  paneLayout: {
    isWorktreeRailOpen: true,
    isTerminalOpen: false,
    isDiffPanelOpen: true,
  },
  setConnection: (connection) => set({ connection }),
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
