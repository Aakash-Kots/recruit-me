"use client";

import { useEffect, useRef, useState } from "react";
import { PaperPlaneRight, Stop } from "@phosphor-icons/react";
import {
  RECRUITER_CHAT_MESSAGE_MAX_CHARS,
  RECRUITER_CHAT_STARTER_QUESTIONS,
} from "@/lib/constants/recruiter-chat";
import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
} from "@/lib/enums/recruiter-chat";
import type { AssessmentChatSocketHandle } from "@/lib/types/recruiter-chat";
import { Button } from "@/shadcn-components/button";
import { ScrollArea } from "@/shadcn-components/scroll-area";
import { Textarea } from "@/shadcn-components/textarea";
import { AssessmentChatMessage } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-message";
import { AssessmentChatThreadSwitcher } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-thread-switcher";
import { useAssessmentChatStore } from "@/stores/assessment-chat-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatOverlayProps = {
  handle: AssessmentChatSocketHandle;
};

type ChatStarterListProps = {
  onPick: (question: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The static starter prompts shown on an empty thread. */
function ChatStarterList({ onPick }: ChatStarterListProps) {
  return (
    <div className="flex flex-col gap-2">
      {RECRUITER_CHAT_STARTER_QUESTIONS.map((question) => (
        <button
          key={question}
          type="button"
          onClick={() => onPick(question)}
          className="cursor-pointer rounded-md border border-border px-3 py-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {question}
        </button>
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Reads the rendered thread from the store rather than props: the socket folds
// every frame into it, so the overlay stays live whether or not it is mounted open.
/** The expanded chat surface: history, starters, and the composer. */
export function AssessmentChatOverlay({ handle }: AssessmentChatOverlayProps) {
  const messages = useAssessmentChatStore((state) => state.messages);
  const isTurnActive = useAssessmentChatStore((state) => state.isTurnActive);
  const threadId = useAssessmentChatStore((state) => state.threadId);
  const error = useAssessmentChatStore((state) => state.error);

  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // The external system is the scroll viewport: a new frame should pin the view to
  // the newest row so a streaming answer stays visible.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function submitDraft(): void {
    const text = draft.trim();
    if (text.length === 0 || isTurnActive) return;
    handle.sendMessage(text);
    setDraft("");
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitDraft();
    }
  }

  const lastMessage = messages.at(-1);
  const canRetry =
    !isTurnActive &&
    lastMessage?.kind === AssessmentChatMessagePayloadKind.Text &&
    lastMessage.role === AssessmentChatMessageRole.Assistant &&
    lastMessage.status === AssessmentChatMessageStatus.Failed;

  function retryLastPrompt(): void {
    const lastUser = [...messages]
      .reverse()
      .find(
        (message) =>
          message.kind === AssessmentChatMessagePayloadKind.Text &&
          message.role === AssessmentChatMessageRole.User,
      );
    if (lastUser?.kind === AssessmentChatMessagePayloadKind.Text) {
      handle.sendMessage(lastUser.text);
    }
  }

  return (
    <div className="flex h-[70vh] max-h-[36rem] flex-col">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Assessment assistant</h2>
        <AssessmentChatThreadSwitcher
          threads={handle.threads}
          currentThreadId={threadId}
          onSelectThread={handle.openThread}
          onNewChat={() => handle.openThread(null)}
        />
      </header>

      <ScrollArea className="min-h-0 flex-1 px-4">
        <div className="flex flex-col gap-4 py-4">
          {messages.length === 0 ? (
            <ChatStarterList onPick={handle.sendMessage} />
          ) : (
            messages.map((message) => (
              <AssessmentChatMessage key={message.ordinal} message={message} />
            ))
          )}
          {canRetry && (
            <div className="flex flex-col gap-2">
              {error !== null && (
                <p className="text-xs text-destructive">{error}</p>
              )}
              <Button variant="outline" size="sm" onClick={retryLastPrompt}>
                Try again
              </Button>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
        <p className="text-xs text-muted-foreground">
          Assessment assistant — advisory. It reads this assessment&apos;s record
          only and never scores, ranks, or compares candidates.
        </p>
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isTurnActive}
            maxLength={RECRUITER_CHAT_MESSAGE_MAX_CHARS}
            placeholder="Ask about this assessment…"
            className="max-h-32 min-h-11 resize-none"
          />
          {isTurnActive ? (
            <Button
              variant="secondary"
              size="icon"
              aria-label="Stop answering"
              onClick={handle.cancel}
            >
              <Stop weight="fill" />
            </Button>
          ) : (
            <Button
              size="icon"
              aria-label="Send message"
              disabled={draft.trim().length === 0}
              onClick={submitDraft}
            >
              <PaperPlaneRight weight="fill" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
