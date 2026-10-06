"use client";

import { ArrowUp, Stop } from "@phosphor-icons/react";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useRef } from "react";
import { CAPTURE_PROMPT_TEXT_MAX_CHARS } from "@/lib/constants/capture";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AgentClientFrameKind,
  AgentSessionDispatchKind,
  AgentSessionStatus,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { isPendingAgentSessionId } from "@/lib/helpers/workbench/to-agent-session-id";
import type {
  AgentSessionChatView,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentComposerProps = {
  session: AgentSessionChatView;
  socket: WorkbenchSocketHandle;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETTING_UP_REASON = "Setting this session up — you can keep typing.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The one line under the box that says why Send will not do anything yet, and
// the only thing `aria-describedby` points at.
function toBlockedReason(session: AgentSessionChatView): string | null {
  if (isPendingAgentSessionId(session.id)) return SETTING_UP_REASON;
  if (session.queuePosition === null) return null;

  return session.queuePosition === 1
    ? "Waiting — 1 turn ahead."
    : `Waiting — ${session.queuePosition} turns ahead.`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Counts and durations only: `composeMs` and `pastedCharCount` say how a prompt
// was assembled without any of it ever leaving as keystrokes.
/** The prompt box for one session, and the Send ⇄ Stop button beside it. */
export function AgentComposer({ session, socket }: AgentComposerProps) {
  const dispatch = useAgentSessionsStore((state) => state.dispatch);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const promptInputId = useId();
  const reasonId = useId();

  // The external system is DOM focus: showing a session should leave the caret
  // where the candidate is about to type, not on the tab they clicked.
  useEffect(() => {
    textareaRef.current?.focus();
  }, [session.id]);

  const isRunning = session.status === AgentSessionStatus.Running;
  const isQueued = session.queuePosition !== null;
  const isPending = isPendingAgentSessionId(session.id);
  const blockedReason = toBlockedReason(session);
  const canSend = session.draft.text.trim().length > 0 && !isPending;

  function handleSend(): void {
    const text = session.draft.text.trim();
    if (text.length === 0 || isPending) return;

    const requestId = crypto.randomUUID();
    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: session.id,
      requestId,
      kind: AgentClientFrameKind.Prompt,
      payload: {
        text,
        composeMs:
          session.draft.composeStartedAt === null
            ? 0
            : Date.now() - session.draft.composeStartedAt,
        pastedCharCount: session.draft.pastedCharCount,
      },
    });

    dispatch({
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: session.id,
      requestId,
      text,
    });
  }

  function handleInterrupt(): void {
    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: session.id,
      requestId: crypto.randomUUID(),
      kind: AgentClientFrameKind.Interrupt,
      payload: {},
    });

    dispatch({
      kind: AgentSessionDispatchKind.InterruptSent,
      agentSessionId: session.id,
    });
  }

  // Enter sends because this is a chat box, not a code editor; Escape is the
  // one key that reaches a turn already in flight.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === "Escape" && (isRunning || isQueued)) {
      event.preventDefault();
      handleInterrupt();
      return;
    }

    if (event.key !== "Enter" || event.shiftKey) return;

    event.preventDefault();
    handleSend();
  }

  return (
    <div className="flex flex-col gap-2 px-4 pb-4">
      <Label htmlFor={promptInputId} className="text-xs">
        Message Claude
      </Label>

      <div className="flex items-end gap-2">
        <Textarea
          id={promptInputId}
          ref={textareaRef}
          value={session.draft.text}
          rows={2}
          maxLength={CAPTURE_PROMPT_TEXT_MAX_CHARS}
          aria-describedby={blockedReason === null ? undefined : reasonId}
          placeholder="Ask Claude to change something in this worktree"
          className="max-h-48 min-h-16 resize-none"
          onKeyDown={handleKeyDown}
          onPaste={(event) =>
            dispatch({
              kind: AgentSessionDispatchKind.DraftPasted,
              agentSessionId: session.id,
              charCount: event.clipboardData.getData("text").length,
            })
          }
          onChange={(event) =>
            dispatch({
              kind: AgentSessionDispatchKind.DraftChanged,
              agentSessionId: session.id,
              text: event.target.value,
              at: Date.now(),
            })
          }
        />

        {isRunning || isQueued ? (
          <Button
            type="button"
            variant="secondary"
            className="cursor-pointer"
            disabled={session.isInterrupting}
            onClick={handleInterrupt}
          >
            <Stop aria-hidden className="size-4" />
            {isRunning ? "Stop" : "Cancel"}
          </Button>
        ) : (
          <PrimaryCtaButton
            type="button"
            className="cursor-pointer"
            disabled={!canSend}
            onClick={handleSend}
          >
            <ArrowUp aria-hidden className="size-4" />
            Send
          </PrimaryCtaButton>
        )}
      </div>

      {blockedReason === null ? null : (
        <p id={reasonId} className="text-muted-foreground text-xs">
          {blockedReason}
        </p>
      )}
    </div>
  );
}
