"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
  WORKBENCH_TERMINAL_INPUT_MAX_CHARS,
  WORKBENCH_TERMINAL_RESIZE_DEBOUNCE_MS,
  WORKBENCH_TERMINAL_SCROLLBACK,
} from "@/lib/constants/workbench";
import {
  TerminalClientFrameKind,
  TerminalServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { toTerminalTheme } from "@/lib/helpers/workbench/terminal-theme";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchChannelRef,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaudeSetupTerminalProps = {
  socket: WorkbenchSocketHandle;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETUP_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Terminal,
  channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A one-shot login, not a durable shell: this terminal is disposed on unmount
// rather than parked in the shell's registry, since its PTY ends with the flow.
/** An xterm bound to the daemon's `claude setup-token` PTY on the reserved channel. */
export function ClaudeSetupTerminal({ socket }: ClaudeSetupTerminalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLSpanElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const { resolvedTheme } = useTheme();

  // The external system is one xterm bound to a socket channel; it must be built
  // on the first non-zero box and torn down when the panel unmounts.
  useEffect(() => {
    const mountElement = mountRef.current;
    const probeElement = probeRef.current;
    if (mountElement === null || probeElement === null) return;

    let terminal: Terminal | null = null;
    let fitAddon: FitAddon | null = null;
    let unsubscribe: (() => void) | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    function sendInput(data: string): void {
      for (
        let offset = 0;
        offset < data.length;
        offset += WORKBENCH_TERMINAL_INPUT_MAX_CHARS
      ) {
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
          kind: TerminalClientFrameKind.Input,
          payload: {
            data: data.slice(offset, offset + WORKBENCH_TERMINAL_INPUT_MAX_CHARS),
          },
        });
      }
    }

    function createTerminal(probe: HTMLSpanElement, mount: HTMLDivElement): void {
      const created = new Terminal({
        allowProposedApi: false,
        convertEol: false,
        cursorBlink: true,
        fontSize: 12,
        fontFamily: getComputedStyle(probe).fontFamily,
        scrollback: WORKBENCH_TERMINAL_SCROLLBACK,
        theme: toTerminalTheme(probe) ?? undefined,
      });
      const addon = new FitAddon();
      created.loadAddon(addon);
      created.open(mount);

      created.onData(sendInput);
      created.onResize(({ cols, rows }) => {
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
          kind: TerminalClientFrameKind.Resize,
          payload: { cols, rows },
        });
      });

      unsubscribe = socket.subscribeChannel({
        channelRef: SETUP_CHANNEL_REF,
        claimDriver: false,
        onFrame: (frame: WorkbenchServerFrame) => {
          if (frame.channel !== WorkbenchChannel.Terminal) return;

          switch (frame.kind) {
            case TerminalServerFrameKind.Output:
              created.write(frame.payload.data);
              return;
            case TerminalServerFrameKind.Truncated:
              created.write(
                `\x1b[0m\r\n[workbench] ${frame.payload.droppedChars} characters dropped to keep up\r\n`,
              );
              return;
            case TerminalServerFrameKind.Exit:
            case TerminalServerFrameKind.Closed:
              return;
          }
        },
      });

      terminal = created;
      terminalRef.current = created;
      fitAddon = addon;
      addon.fit();

      // The real size the daemon spawns or resizes the PTY to; the connect frame
      // may have already spawned it at a default before this mounts.
      socket.send({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Terminal,
        channelId: WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
        kind: TerminalClientFrameKind.Open,
        payload: { cols: created.cols, rows: created.rows },
      });
    }

    // The panel animates in from zero height, so the first callback with a real
    // box is both the creation point and the ordinary resize path.
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (entry === undefined) return;

      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;

      if (terminal === null) {
        createTerminal(probeElement, mountElement);
        return;
      }

      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(
        () => fitAddon?.fit(),
        WORKBENCH_TERMINAL_RESIZE_DEBOUNCE_MS,
      );
    });
    resizeObserver.observe(mountElement);

    return () => {
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      unsubscribe?.();
      terminalRef.current = null;
      terminal?.dispose();
    };
  }, [socket]);

  // The tokens are re-read rather than recomputed, so a theme toggle follows the
  // app without touching the buffer.
  useEffect(() => {
    const terminal = terminalRef.current;
    const probeElement = probeRef.current;
    if (terminal === null || probeElement === null) return;

    const theme = toTerminalTheme(probeElement);
    if (theme !== null) terminal.options.theme = theme;
  }, [resolvedTheme]);

  return (
    <div className="relative h-full min-h-0">
      <span ref={probeRef} aria-hidden className="sr-only font-mono" />
      <div ref={mountRef} className="h-full w-full px-2 pt-1" />
    </div>
  );
}
