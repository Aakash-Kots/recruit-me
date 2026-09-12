import { create } from "zustand";
import { reduceAgentSessions } from "@/lib/helpers/workbench/reduce-agent-sessions";
import type {
  AgentSessionDispatch,
  AgentSessionsView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentSessionsStore = AgentSessionsView & {
  dispatch: (action: AgentSessionDispatch) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Its own store rather than a slice of `useWorkbenchStore`: a running turn
// rewrites this state on every token, and the tab strip must not re-render with it.
/** Every agent session the workbench is holding, as the chat renders them. */
export const useAgentSessionsStore = create<AgentSessionsStore>((set) => ({
  sessions: {},
  nextPendingSessionIndex: 0,
  dispatch: (action) => set((state) => reduceAgentSessions(state, action)),
}));
