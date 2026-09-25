"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowClockwise, Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { CopilotComposer } from "@/app/org/[orgSlug]/copilot/components/copilot-composer";
import { CopilotEmptyState } from "@/app/org/[orgSlug]/copilot/components/copilot-empty-state";
import { CopilotMessage } from "@/app/org/[orgSlug]/copilot/components/copilot-message";
import { CopilotReaderBanner } from "@/app/org/[orgSlug]/copilot/components/copilot-reader-banner";
import { useCopilotSocket } from "@/hooks/use-copilot-socket";
import { COPILOT_DEFAULT_THREAD_TITLE } from "@/lib/constants/copilot";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { buildCopilotRoute } from "@/lib/helpers/routes/build-org-route";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { CopilotEntity } from "@/lib/schemas";
import type {
  CopilotConnectionClosure,
  CopilotMessageView,
  CopilotUserMessageView,
  LoadedCopilotThread,
} from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotConversationProps = {
  organizationId: string;
  orgSlug: string;
  /** The thread the URL named, or null on a fresh `/copilot`. */
  initialThread: LoadedCopilotThread | null;
  /** Chips resolved from a `?focus=` deep link, pinned to the first message. */
  initialFocus: CopilotEntity[];
};

type CopilotSessionProps = CopilotConversationProps & {
  onNewChat: () => void;
};

type CopilotHeaderProps = {
  title: string;
  canStartNewChat: boolean;
  onNewChat: () => void;
};

type CopilotMessageListProps = {
  messages: CopilotMessageView[];
  error: string | null;
  canRetry: boolean;
  onRetry: () => void;
};

type CopilotClosedNoticeProps = {
  closure: CopilotConnectionClosure;
  onReconnect: () => void;
  onNewChat: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A reader scrolled further up than this is reading history, so a streaming
// answer must not yank them back down.
const PIN_TO_BOTTOM_THRESHOLD_PX = 80;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The title row: the thread's name and the button that starts a fresh chat. */
function CopilotHeader({ title, canStartNewChat, onNewChat }: CopilotHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 sm:px-6">
      <h1 className="truncate text-sm font-semibold">{title}</h1>
      {canStartNewChat && (
        <Button
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={onNewChat}
        >
          <Plus />
          New chat
        </Button>
      )}
    </header>
  );
}

/** The scrolling message column, pinned to the newest row while the reader is at the bottom. */
function CopilotMessageList({
  messages,
  error,
  canRetry,
  onRetry,
}: CopilotMessageListProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const isPinnedRef = useRef(true);

  function handleScroll(): void {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    const distanceFromBottom =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    isPinnedRef.current = distanceFromBottom <= PIN_TO_BOTTOM_THRESHOLD_PX;
  }

  // The external system is the scroll viewport: each new frame keeps a pinned
  // reader on the newest row so a streaming answer stays in view.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null || !isPinnedRef.current) return;
    viewport.scrollTop = viewport.scrollHeight;
  }, [messages]);

  return (
    <div
      ref={viewportRef}
      onScroll={handleScroll}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
        {messages.length === 0 ? (
          <CopilotEmptyState />
        ) : (
          messages.map((message) => (
            <CopilotMessage key={message.ordinal} message={message} />
          ))
        )}
        {canRetry && (
          <div className="flex flex-col items-start gap-2">
            {error !== null && <p className="text-xs text-destructive">{error}</p>}
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={onRetry}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Why the socket stopped for good, with the one action that can still help. */
function CopilotClosedNotice({
  closure,
  onReconnect,
  onNewChat,
}: CopilotClosedNoticeProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3">
      <p className="text-sm text-muted-foreground">{closure.reason}</p>
      {closure.canReconnect ? (
        <Button
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={onReconnect}
        >
          <ArrowClockwise />
          Reconnect
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={onNewChat}
        >
          <Plus />
          New chat
        </Button>
      )}
    </div>
  );
}

// One mounted session is one thread: starting a new chat remounts it, so the
// reducer, the socket and the pinned draft all start clean together.
/** A single thread's live view: header, messages, and the composer or reader banner. */
function CopilotSession({
  organizationId,
  orgSlug,
  initialThread,
  initialFocus,
  onNewChat,
}: CopilotSessionProps) {
  const { state, sendMessage, cancel, reconnect } = useCopilotSocket({
    organizationId,
    orgSlug,
    initialThread,
  });
  const [focusDraft, setFocusDraft] = useState<CopilotEntity[]>(initialFocus);

  const { messages, isTurnActive, closure, error } = state;
  const isReader = initialThread?.access === CopilotThreadAccess.Reader;
  const userMessages = messages.filter(
    (message): message is CopilotUserMessageView =>
      message.kind === CopilotMessagePayloadKind.User,
  );
  const lastUserMessage = userMessages.at(-1);
  // The server titles a thread from its first message, so a new chat mirrors that.
  const firstUserMessage = userMessages[0];
  const title =
    initialThread?.title ??
    (firstUserMessage === undefined
      ? COPILOT_DEFAULT_THREAD_TITLE
      : deriveSessionTitle(firstUserMessage.text));
  const canRetry =
    !isReader &&
    !isTurnActive &&
    closure === null &&
    messages.at(-1)?.status === CopilotMessageStatus.Failed;

  function handleSend(text: string): void {
    sendMessage(text, focusDraft);
    setFocusDraft([]);
  }

  function handleRetry(): void {
    if (lastUserMessage === undefined) return;
    sendMessage(lastUserMessage.text, lastUserMessage.focus);
  }

  function handleRemoveFocus(entity: CopilotEntity): void {
    setFocusDraft((draft) =>
      draft.filter(
        (pinned) => !(pinned.kind === entity.kind && pinned.id === entity.id),
      ),
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <CopilotHeader
        title={title}
        canStartNewChat={messages.length > 0}
        onNewChat={onNewChat}
      />
      <CopilotMessageList
        messages={messages}
        error={error}
        canRetry={canRetry}
        onRetry={handleRetry}
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-4 sm:px-6">
        {closure !== null && (
          <CopilotClosedNotice
            closure={closure}
            onReconnect={reconnect}
            onNewChat={onNewChat}
          />
        )}
        {isReader ? (
          <CopilotReaderBanner authorName={initialThread.authorName} />
        ) : (
          <CopilotComposer
            focus={focusDraft}
            onRemoveFocus={handleRemoveFocus}
            isTurnActive={isTurnActive}
            isDisabled={closure !== null}
            onSend={handleSend}
            onCancel={cancel}
          />
        )}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A new chat's first send rewrites the URL in place, so navigating to `/copilot`
// may land on this same mounted page; the generation key forces the clean remount.
/** The copilot page's client surface: one live session, restartable as a new chat. */
export function CopilotConversation(props: CopilotConversationProps) {
  const router = useRouter();
  const [generation, setGeneration] = useState(0);
  const isFirstSession = generation === 0;

  function handleNewChat(): void {
    setGeneration((current) => current + 1);
    router.push(buildCopilotRoute({ slug: props.orgSlug }));
  }

  return (
    <CopilotSession
      key={generation}
      organizationId={props.organizationId}
      orgSlug={props.orgSlug}
      initialThread={isFirstSession ? props.initialThread : null}
      initialFocus={isFirstSession ? props.initialFocus : []}
      onNewChat={handleNewChat}
    />
  );
}
