import { type IPty, spawn } from "bun-pty";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
} from "@/lib/constants/workbench";
import {
  AgentCredentialStatus,
  AgentProviderKind,
  AssessmentSessionEventKind,
  ControlServerFrameKind,
  TerminalClientFrameKind,
  TerminalClosedReason,
  TerminalServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { createRedactingPtyReader } from "@/lib/helpers/workbench/redacting-pty-reader";
import type { WorkbenchClientFrame } from "@/lib/schemas";
import type {
  RedactingPtyReader,
  WorkbenchChannelRef,
} from "@/lib/types/workbench";
import type { HonoClient } from "../hono-client/hono-client.ts";
import type { TelemetryForwarder } from "../telemetry/telemetry-forwarder.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";
import type { CredentialStore } from "./credential-store.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateSetupTokenFlowInput = {
  broadcaster: Broadcaster;
  client: HonoClient;
  forwarder: TelemetryForwarder;
  credentialStore: CredentialStore;
};

type SetupTokenTerminalFrame = Extract<
  WorkbenchClientFrame,
  { channel: WorkbenchChannel.Terminal }
>;

type HandleTerminalFrameInput = {
  socket: WorkbenchSocket;
  frame: SetupTokenTerminalFrame;
};

// The setup-token PTY is one command, not a shell, so exactly one runs at a time
// and its reader outlives it just long enough to escrow what it captured.
/** The `claude setup-token` exchange the daemon drives on the reserved channel. */
export type SetupTokenFlow = {
  /** Spawn the exchange in a dedicated PTY, or resize the one already running. */
  connect: () => void;
  /** Drop the in-memory token and kill any running exchange after an at-rest revoke. */
  disconnect: () => void;
  /** Route a browser terminal frame for the reserved channel to the exchange. */
  handleTerminalFrame: (input: HandleTerminalFrameInput) => void;
};

type SetupTokenPtySlot = {
  pty: IPty;
  reader: RedactingPtyReader;
  isExited: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHELL_PATH = "/bin/bash";

// Interactive so `.bashrc` puts the installers' `claude` on PATH; `-c` runs the
// one command and exits. The env omits WORKBENCH_PTY_ID, so the shell hook stays
// dormant and no `terminal_command_executed` event is recorded for it.
const SETUP_TOKEN_COMMAND = "claude setup-token";
const SHELL_ARGS = ["-ic", SETUP_TOKEN_COMMAND];

const SETUP_TOKEN_CWD = "/home/user";

// A default only until the browser's terminal sends its real size on `open`.
const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 24;

const SETUP_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Terminal,
  channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Built from scratch, never inherited: the daemon's own env holds every sandbox
// secret, and setup-token is run fresh so a stale token can never suppress it.
function buildSetupTokenEnv(): Record<string, string> {
  const { PATH, HOME, USER, LANG } = process.env;
  return {
    PATH: PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: HOME ?? "/home/user",
    USER: USER ?? "user",
    SHELL: SHELL_PATH,
    LANG: LANG ?? "C.UTF-8",
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
    GIT_TERMINAL_PROMPT: "0",
  };
}

// bun-pty reports the signal as a number on Linux, which the browser never
// renders; a signalled command has no meaningful exit code.
function toExitPayload(
  exitCode: number,
  signal: number | string | undefined,
): { exitCode: number | null; signal: string | null } {
  if (signal === undefined || signal === 0 || signal === "") {
    return { exitCode, signal: null };
  }

  return { exitCode: null, signal: String(signal) };
}

// /////////////////////////////////////////////
/* Flow */
// /////////////////////////////////////////////

/** Wire the setup-token PTY to the reserved terminal channel and the escrow route. */
export function createSetupTokenFlow({
  broadcaster,
  client,
  forwarder,
  credentialStore,
}: CreateSetupTokenFlowInput): SetupTokenFlow {
  let currentSlot: SetupTokenPtySlot | null = null;

  function publishOutput(data: string): void {
    broadcaster.publish(SETUP_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
      seq,
      kind: TerminalServerFrameKind.Output,
      payload: { data },
    }));
  }

  function publishExit(exitCode: number | null, signal: string | null): void {
    broadcaster.publish(SETUP_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
      seq,
      kind: TerminalServerFrameKind.Exit,
      payload: { exitCode, signal },
    }));
  }

  function publishClosed(reason: TerminalClosedReason): void {
    broadcaster.publish(SETUP_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
      seq,
      kind: TerminalServerFrameKind.Closed,
      payload: { reason },
    }));
  }

  function publishCredentialActive(tokenHint: string): void {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.AgentCredentialChanged,
      payload: { status: AgentCredentialStatus.Active, tokenHint },
    }));
  }

  // The store is set before the escrow POST so the token is live for this
  // session even if the sealed copy fails to persist; a failed reopen re-prompts.
  async function completeConnect(
    exitCode: number,
    token: string | null,
  ): Promise<void> {
    if (exitCode !== 0 || token === null) return;

    credentialStore.set(token);
    const provider = AgentProviderKind.ClaudeCode;
    try {
      await client.saveAgentCredential({ provider, token });
    } catch (error) {
      console.error("[setup-token] escrow failed", error);
    }

    forwarder.track({
      kind: AssessmentSessionEventKind.AgentCredentialConnected,
      worktreeId: null,
      agentSessionId: null,
      payload: { provider },
    });
    publishCredentialActive(token.slice(-4));
  }

  function ensureSpawned(cols: number, rows: number): void {
    if (currentSlot !== null && !currentSlot.isExited) {
      currentSlot.pty.resize(cols, rows);
      return;
    }

    try {
      const pty = spawn(SHELL_PATH, SHELL_ARGS, {
        name: "xterm-256color",
        cols,
        rows,
        cwd: SETUP_TOKEN_CWD,
        env: buildSetupTokenEnv(),
      });
      const slot: SetupTokenPtySlot = {
        pty,
        reader: createRedactingPtyReader(),
        isExited: false,
      };
      currentSlot = slot;

      // Every byte is scrubbed by the reader before it is framed, so the token
      // that setup-token prints never reaches the ring buffer or the browser.
      pty.onData((chunk) => {
        const safe = slot.reader.push(chunk);
        if (safe !== "") publishOutput(safe);
      });

      pty.onExit((event) => {
        slot.isExited = true;
        const tail = slot.reader.flush();
        if (tail !== "") publishOutput(tail);

        const payload = toExitPayload(event.exitCode, event.signal);
        publishExit(payload.exitCode, payload.signal);
        if (currentSlot === slot) currentSlot = null;
        void completeConnect(event.exitCode, slot.reader.capturedToken());
      });
    } catch (error) {
      // Never on the wire: the message can name paths inside the sandbox.
      console.error("[setup-token] spawn failed", error);
      publishClosed(TerminalClosedReason.SpawnFailed);
    }
  }

  return {
    connect: () => ensureSpawned(DEFAULT_COLS, DEFAULT_ROWS),

    // A killed PTY exits with a signal, so its `completeConnect` returns without
    // re-escrowing the token this disconnect just dropped.
    disconnect: () => {
      credentialStore.clear();
      if (currentSlot !== null && !currentSlot.isExited) currentSlot.pty.kill();
      currentSlot = null;
    },

    handleTerminalFrame: ({ socket, frame }) => {
      switch (frame.kind) {
        case TerminalClientFrameKind.Open:
          ensureSpawned(frame.payload.cols, frame.payload.rows);
          return;

        case TerminalClientFrameKind.Input:
          if (currentSlot !== null && !currentSlot.isExited) {
            currentSlot.pty.write(frame.payload.data);
          }
          return;

        case TerminalClientFrameKind.Resize:
          if (currentSlot !== null && !currentSlot.isExited) {
            currentSlot.pty.resize(frame.payload.cols, frame.payload.rows);
          }
          return;

        // Detaches this connection only; the exchange is not the candidate's to
        // keep alive, but closing the drawer must not abort a login in progress.
        case TerminalClientFrameKind.Close:
          broadcaster.detachChannel(socket, SETUP_CHANNEL_REF);
          return;
      }
    },
  };
}
