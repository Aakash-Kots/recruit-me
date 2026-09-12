"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTheme } from "next-themes";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_TERMINAL_INPUT_MAX_CHARS,
  WORKBENCH_TERMINAL_RESIZE_DEBOUNCE_MS,
  WORKBENCH_TERMINAL_SCROLLBACK,
} from "@/lib/constants/workbench";
import {
  TerminalClientFrameKind,
  TerminalServerFrameKind,
  WorkbenchChannel,
  WorkbenchConnectionStatus,
  WorkbenchDispatchKind,
  WorkbenchPtyStatus,
} from "@/lib/enums/workbench";
import { toTerminalTheme } from "@/lib/helpers/workbench/terminal-theme";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchSocketHandle,
  WorkbenchTerminalSession,
} from "@/lib/types/workbench";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseWorkbenchTerminalSessionInput = {
  worktreeId: string;
  /** Owned by the shell, so every session outlives the pane it is mounted into. */
  sessionsRef: RefObject<Map<string, WorkbenchTerminalSession>>;
  socket: WorkbenchSocketHandle;
};

type WorkbenchTerminalSessionRefs = {
  /** Where the session's host element is appended; must have a real box to paint. */
  mountRef: RefObject<HTMLDivElement | null>;
  // Inside the themed tree, so it inherits both the custom properties and the
  // resolved mono stack — neither of which is readable from a detached node.
  /** The hidden span the theme and font family are read off. */
  probeRef: RefObject<HTMLSpanElement | null>;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external system is one xterm instance per worktree, deliberately outliving
// every pane it is mounted into so its scrollback survives closing the drawer.
/** Mount this worktree's terminal into the returned ref, creating it on first sight. */
export function useWorkbenchTerminalSession({
  worktreeId,
  sessionsRef,
  socket,
}: UseWorkbenchTerminalSessionInput): WorkbenchTerminalSessionRefs {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLSpanElement | null>(null);
  const renderedGenerationRef = useRef(0);

  // The terminal is built from a layout callback rather than from render, so
  // this is what tells the effects below that there is something to talk to.
  const [isTerminalReady, setIsTerminalReady] = useState(false);

  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const socketStatus = useWorkbenchStore(
    (state) => state.connection.socketStatus,
  );
  const pty = useWorkbenchStore((state) => state.terminal.ptys[worktreeId]);
  const { resolvedTheme } = useTheme();

  const ptyStatus = pty?.status;
  const replayGeneration = pty?.replayGeneration ?? 0;

  const sendInput = useCallback(
    (data: string): void => {
      for (
        let offset = 0;
        offset < data.length;
        offset += WORKBENCH_TERMINAL_INPUT_MAX_CHARS
      ) {
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: worktreeId,
          kind: TerminalClientFrameKind.Input,
          payload: {
            data: data.slice(
              offset,
              offset + WORKBENCH_TERMINAL_INPUT_MAX_CHARS,
            ),
          },
        });
      }
    },
    [socket, worktreeId],
  );

  // E1: create the host, mount it, and build the terminal on the first non-zero
  // box — xterm requires a parent with dimensions at `open()`.
  useEffect(() => {
    const mountElement = mountRef.current;
    const probeElement = probeRef.current;
    if (mountElement === null || probeElement === null) return;

    const sessions = sessionsRef.current;
    const session: WorkbenchTerminalSession = sessions.get(worktreeId) ?? {
      terminal: null,
      fitAddon: null,
      hostElement: document.createElement("div"),
      unsubscribe: null,
    };
    session.hostElement.className = "h-full w-full";
    sessions.set(worktreeId, session);
    mountElement.appendChild(session.hostElement);

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    function createTerminal(probe: HTMLSpanElement): void {
      const terminal = new Terminal({
        allowProposedApi: false,
        convertEol: false,
        cursorBlink: true,
        fontSize: 12,
        fontFamily: getComputedStyle(probe).fontFamily,
        scrollback: WORKBENCH_TERMINAL_SCROLLBACK,
        theme: toTerminalTheme(probe) ?? undefined,
      });
      const fitAddon = new FitAddon();
      terminal.loadAddon(fitAddon);
      terminal.open(session.hostElement);

      terminal.onData(sendInput);
      // xterm fires this only when the geometry actually changed, so the frame
      // is already deduplicated and needs no cols/rows bookkeeping here.
      terminal.onResize(({ cols, rows }) => {
        socket.send({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: worktreeId,
          kind: TerminalClientFrameKind.Resize,
          payload: { cols, rows },
        });
      });
      // `false` means "do not process": the chord still bubbles to the shell's
      // window listener instead of writing \x1c into the PTY.
      terminal.attachCustomKeyEventHandler(
        (event) =>
          !(
            event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            event.code === "Backquote"
          ),
      );

      session.terminal = terminal;
      session.fitAddon = fitAddon;
      session.unsubscribe ??= socket.subscribeChannel({
        channelRef: {
          channel: WorkbenchChannel.Terminal,
          channelId: worktreeId,
        },
        claimDriver: false,
        onFrame: (frame: WorkbenchServerFrame) => {
          if (frame.channel !== WorkbenchChannel.Terminal) return;

          switch (frame.kind) {
            case TerminalServerFrameKind.Output:
              terminal.write(frame.payload.data);
              return;
            // A drop can land mid-escape-sequence, so the reset comes first.
            case TerminalServerFrameKind.Truncated:
              terminal.write(
                `\x1b[0m\r\n[workbench] ${frame.payload.droppedChars} characters dropped to keep up\r\n`,
              );
              return;
            case TerminalServerFrameKind.Exit:
            case TerminalServerFrameKind.Closed:
              return;
          }
        },
      });

      fitAddon.fit();
      setIsTerminalReady(true);
    }

    // The panel animates in from zero height, so the first callback with a real
    // box is both the creation point and the ordinary resize path.
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (entry === undefined) return;

      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;

      if (session.terminal === null) {
        createTerminal(probeElement);
        return;
      }

      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(
        () => session.fitAddon?.fit(),
        WORKBENCH_TERMINAL_RESIZE_DEBOUNCE_MS,
      );
    });
    resizeObserver.observe(mountElement);

    // A re-shown xterm paints blank until forced, and the scroll offset rides
    // along with the DOM move rather than being restored.
    if (session.terminal !== null) {
      session.fitAddon?.fit();
      session.terminal.refresh(0, session.terminal.rows - 1);
      session.terminal.scrollToBottom();
      setIsTerminalReady(true);
    }

    // Neither `dispose` nor `unsubscribe`: unmounting a pane must not cost the
    // candidate the shell they left running in it.
    return () => {
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      session.hostElement.remove();
    };
  }, [sendInput, sessionsRef, socket, worktreeId]);

  // E2: open the PTY, and re-open it after a reconnect — `SocketClosed` returns
  // every open pty to idle, so this is the only code path either needs.
  useEffect(() => {
    const terminal = sessionsRef.current.get(worktreeId)?.terminal;
    if (
      !isTerminalReady ||
      terminal === undefined ||
      terminal === null ||
      socketStatus !== WorkbenchConnectionStatus.Connected ||
      (ptyStatus !== undefined && ptyStatus !== WorkbenchPtyStatus.Idle)
    ) {
      return;
    }

    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: worktreeId,
      kind: TerminalClientFrameKind.Open,
      payload: { cols: terminal.cols, rows: terminal.rows },
    });
    dispatch({ kind: WorkbenchDispatchKind.TerminalOpenSent, worktreeId });
  }, [
    dispatch,
    isTerminalReady,
    ptyStatus,
    sessionsRef,
    socket,
    socketStatus,
    worktreeId,
  ]);

  // E3: keystrokes are refused visibly rather than swallowed by a `send` that
  // silently no-ops while the socket is down.
  useEffect(() => {
    const terminal = sessionsRef.current.get(worktreeId)?.terminal;
    if (terminal === undefined || terminal === null) return;

    terminal.options.disableStdin =
      socketStatus !== WorkbenchConnectionStatus.Connected;
  }, [isTerminalReady, sessionsRef, socketStatus, worktreeId]);

  // E4: the tokens are re-read rather than recomputed, so a theme toggle follows
  // the app without touching the buffer.
  useEffect(() => {
    const terminal = sessionsRef.current.get(worktreeId)?.terminal;
    const probeElement = probeRef.current;
    if (terminal === undefined || terminal === null || probeElement === null)
      return;

    const theme = toTerminalTheme(probeElement);
    if (theme !== null) terminal.options.theme = theme;
  }, [isTerminalReady, resolvedTheme, sessionsRef, worktreeId]);

  // E5: a replay gap means the browser's scrollback is untrustworthy while the
  // shell behind it is fine, so the buffer is cleared and streaming continues.
  useEffect(() => {
    if (replayGeneration === renderedGenerationRef.current) return;

    renderedGenerationRef.current = replayGeneration;
    sessionsRef.current.get(worktreeId)?.terminal?.clear();
  }, [isTerminalReady, replayGeneration, sessionsRef, worktreeId]);

  return { mountRef, probeRef };
}
