import type { AgentProviderKind } from "@/lib/enums/workbench";
import type { AgentStreamEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What a provider needs to open (or resume) one conversation in a worktree. */
export type StartAgentSessionInput = {
  /** Absolute worktree path the agent runs in. */
  cwd: string;
  /** A prior provider session to resume, or null to start fresh. */
  providerSessionId: string | null;
  /** The candidate's plaintext credential; never leaves the provider. */
  credentialToken: string;
};

/** A live handle to one agent conversation, owned by the supervisor. */
export type AgentSessionHandle = {
  /** Feed one user prompt into the running conversation. */
  send: (text: string) => void;
  /** The turn's provider-neutral events, consumed exactly once. */
  events: () => AsyncIterable<AgentStreamEvent>;
  /** Ask the provider to abort the in-flight turn. */
  interrupt: () => Promise<void>;
  /** Close the conversation and release the underlying process. */
  dispose: () => Promise<void>;
  /** The provider session id once known, for the next resume. */
  readProviderSessionId: () => string | null;
};

// The seam lets a second backend drop in behind the same supervisor and wire:
// the supervisor speaks only `AgentStreamEvent`, never a vendor SDK type.
/** The pluggable agent backend the supervisor drives, one conversation per session. */
export type AgentProvider = {
  kind: AgentProviderKind;
  /**
   * Opens a session synchronously; spawn, auth and resume failures surface as an
   * `agent_error` event on `events()`, never as a throw.
   */
  startSession: (input: StartAgentSessionInput) => AgentSessionHandle;
};
