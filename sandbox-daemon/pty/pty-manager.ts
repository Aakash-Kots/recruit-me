import { type IPty, spawn } from "bun-pty";
import {
  WORKBENCH_TERMINAL_BACKPRESSURE_MAX_BYTES,
  WORKBENCH_TERMINAL_COALESCE_MS,
} from "@/lib/constants/workbench";
import { TerminalClosedReason } from "@/lib/enums/workbench";
import { buildTerminalShellEnv } from "@/lib/helpers/workbench/build-terminal-shell-env";
import {
  appendTerminalOutput,
  takeTerminalOutputFrame,
} from "@/lib/helpers/workbench/terminal-output-buffer";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type { TerminalOutputBuffer } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One PTY's geometry, which `open` and `resize` both carry. */
export type PtySizeInput = {
  worktreeId: string;
  cols: number;
  rows: number;
};

/** One coalesced batch of a shell's output, with whatever was dropped to stay bounded. */
export type PtyOutputInput = {
  worktreeId: string;
  data: string;
  /** Zero unless the shell outran the socket; reported once, on the frame that follows it. */
  droppedChars: number;
};

/** How one shell ended: exactly one of these is set. */
export type PtyExitInput = {
  worktreeId: string;
  exitCode: number | null;
  signal: string | null;
};

/** What the manager needs to reach the world; it knows nothing about channels. */
export type CreatePtyManagerInput = {
  onOutput: (input: PtyOutputInput) => void;
  onExit: (input: PtyExitInput) => void;
  /** Unflushed bytes on this worktree's channel, which is what gates a publish. */
  readBufferedAmount: (worktreeId: string) => number;
};

/** One shell per worktree, spawned on demand and outliving the socket that asked for it. */
export type PtyManager = {
  /** Record the worktrees whose paths exist on disk; a terminal refuses any other id. */
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** Why the shell could not be opened, or null once it is live. */
  open: (input: PtySizeInput) => TerminalClosedReason | null;
  write: (worktreeId: string, data: string) => void;
  resize: (input: PtySizeInput) => void;
  /** Kill this worktree's shell and forget it, for a worktree being removed. */
  close: (worktreeId: string) => void;
};

type PtySlot = {
  pty: IPty;
  pending: TerminalOutputBuffer;
  flushTimer: ReturnType<typeof setTimeout> | null;
  isExited: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `-i`, not `-l`: an interactive shell sources `~/.bashrc` unconditionally,
// which is where the bun installer's PATH block and the command hook live.
const SHELL_PATH = "/bin/bash";
const SHELL_ARGS = ["-i"];

const EMPTY_PENDING: TerminalOutputBuffer = { pending: "", droppedChars: 0 };

// /////////////////////////////////////////////
/* Manager */
// /////////////////////////////////////////////

// Slot fields are mutated in place, the same way `socket.data.lastPongAt` is:
// the immutability rule governs domain data, and the pure half of this file is
// the output buffer helper it delegates every bound to.
/** Create the daemon's shells: one per worktree, bounded and coalesced. */
export function createPtyManager({
  onOutput,
  onExit,
  readBufferedAmount,
}: CreatePtyManagerInput): PtyManager {
  const worktreesById = new Map<string, WorkbenchWorktree>();
  const slots = new Map<string, PtySlot>();

  // The whole backpressure policy: a browser that is not draining gets nothing
  // published and the pending buffer absorbs the difference until it cannot.
  function flush(worktreeId: string, slot: PtySlot): void {
    slot.flushTimer = null;
    if (slot.pending.pending === "" && slot.pending.droppedChars === 0) return;

    if (readBufferedAmount(worktreeId) > WORKBENCH_TERMINAL_BACKPRESSURE_MAX_BYTES) {
      arm(worktreeId, slot);
      return;
    }

    const take = takeTerminalOutputFrame(slot.pending);
    slot.pending = take.rest;
    onOutput({ worktreeId, data: take.data, droppedChars: take.droppedChars });

    if (slot.pending.pending !== "") arm(worktreeId, slot);
  }

  // The gate is skipped on purpose: the shell is gone, the pending buffer is
  // already capped, and an `exit` frame that overtook its own output would read
  // as a command that produced nothing.
  function drain(worktreeId: string, slot: PtySlot): void {
    while (slot.pending.pending !== "" || slot.pending.droppedChars !== 0) {
      const take = takeTerminalOutputFrame(slot.pending);
      slot.pending = take.rest;
      onOutput({ worktreeId, data: take.data, droppedChars: take.droppedChars });
    }
  }

  function arm(worktreeId: string, slot: PtySlot): void {
    if (slot.flushTimer !== null) return;
    slot.flushTimer = setTimeout(
      () => flush(worktreeId, slot),
      WORKBENCH_TERMINAL_COALESCE_MS,
    );
  }

  // A signalled shell has no meaningful exit code, and bun-pty reports the
  // signal as a number on Linux, which the browser never renders.
  function toExitInput(
    worktreeId: string,
    exitCode: number,
    signal: number | string | undefined,
  ): PtyExitInput {
    if (signal === undefined || signal === 0 || signal === "") {
      return { worktreeId, exitCode, signal: null };
    }

    return { worktreeId, exitCode: null, signal: String(signal) };
  }

  return {
    adoptWorktrees: (worktrees) => {
      for (const worktree of worktrees) worktreesById.set(worktree.id, worktree);
    },

    open: ({ worktreeId, cols, rows }) => {
      // Bootstrap has not handed over any paths yet, which is a retry rather
      // than a verdict about this worktree.
      if (worktreesById.size === 0) return TerminalClosedReason.NotReady;

      const worktree = worktreesById.get(worktreeId);
      if (worktree === undefined) return TerminalClosedReason.WorktreeUnknown;

      // A live shell is attached to, not replaced: this is what makes the PTY
      // survive a dropped socket. The size is applied because the browser that
      // reconnected may have been resized while it was away.
      const existing = slots.get(worktreeId);
      if (existing !== undefined && !existing.isExited) {
        existing.pty.resize(cols, rows);
        return null;
      }

      try {
        const pty = spawn(SHELL_PATH, SHELL_ARGS, {
          name: "xterm-256color",
          cols,
          rows,
          cwd: worktree.path,
          env: buildTerminalShellEnv({ worktreeId, processEnv: process.env }),
        });

        const slot: PtySlot = {
          pty,
          pending: EMPTY_PENDING,
          flushTimer: null,
          isExited: false,
        };
        slots.set(worktreeId, slot);

        pty.onData((chunk) => {
          slot.pending = appendTerminalOutput(slot.pending, chunk);
          arm(worktreeId, slot);
        });

        // Drained synchronously so the last line of a failing command is not
        // lost, and the slot is kept so `seq` on this channel stays monotonic.
        pty.onExit((event) => {
          slot.isExited = true;
          if (slot.flushTimer !== null) clearTimeout(slot.flushTimer);
          slot.flushTimer = null;
          drain(worktreeId, slot);
          onExit(toExitInput(worktreeId, event.exitCode, event.signal));
        });

        return null;
      } catch (error) {
        // Never on the wire: the message can name paths inside the sandbox.
        console.error("[pty] spawn failed", worktreeId, error);
        return TerminalClosedReason.SpawnFailed;
      }
    },

    // Dropped silently on a dead shell: the browser's cue to respawn is the
    // `exit` frame it already has.
    write: (worktreeId, data) => {
      const slot = slots.get(worktreeId);
      if (slot === undefined || slot.isExited) return;

      slot.pty.write(data);
    },

    resize: ({ worktreeId, cols, rows }) => {
      const slot = slots.get(worktreeId);
      if (slot === undefined || slot.isExited) return;

      slot.pty.resize(cols, rows);
    },

    // The worktree is being deleted, so the shell goes with it: a detach would
    // leave the process alive with no path left on disk to run in.
    close: (worktreeId) => {
      const slot = slots.get(worktreeId);
      if (slot !== undefined) {
        if (slot.flushTimer !== null) clearTimeout(slot.flushTimer);
        if (!slot.isExited) slot.pty.kill();
        slots.delete(worktreeId);
      }
      worktreesById.delete(worktreeId);
    },
  };
}
