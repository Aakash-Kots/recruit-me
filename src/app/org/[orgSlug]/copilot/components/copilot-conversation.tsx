"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowClockwise, Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { CopilotComposer } from "@/app/org/[orgSlug]/copilot/components/copilot-composer";
import { CopilotEmptyState } from "@/app/org/[orgSlug]/copilot/components/copilot-empty-state";
import { CopilotHeader } from "@/app/org/[orgSlug]/copilot/components/copilot-header";
import { CopilotReaderBanner } from "@/app/org/[orgSlug]/copilot/components/copilot-reader-banner";
import { CopilotTurn } from "@/app/org/[orgSlug]/copilot/components/copilot-turn";
import { useCopilotSocket } from "@/hooks/use-copilot-socket";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { buildCopilotActionRetryPrompt } from "@/lib/helpers/copilot/build-copilot-action-retry-prompt";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import { buildCopilotRoute } from "@/lib/helpers/routes/build-org-route";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { CopilotActionPreview, CopilotEntity } from "@/lib/schemas";
import type {
  CopilotActionViewer,
  CopilotConnectionClosure,
  CopilotTurnView,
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
  /** The viewer's first name, for the new chat's greeting. */
  firstName: string;
  /** Managers may list every member's threads in History. */
  canReadAllThreads: boolean;
};

type CopilotSessionProps = CopilotConversationProps & {
  onNewChat: () => void;
};

type CopilotMessageListProps = {
  turns: CopilotTurnView[];
  error: string | null;
  canRetry: boolean;
  onRetry: () => void;
  viewer: CopilotActionViewer;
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

/** The scrolling message column, pinned to the newest row while the reader is at the bottom. */
function CopilotMessageList({
  turns,
  error,
  canRetry,
  onRetry,
  viewer,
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
  }, [turns]);

  return (
    <div
      ref={viewportRef}
      onScroll={handleScroll}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6">
        {turns.map((turn, index) => (
          <CopilotTurn
            key={turn.user.ordinal}
            turn={turn}
            retry={
              canRetry && index === turns.length - 1 ? { error, onRetry } : null
            }
            viewer={viewer}
          />
        ))}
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
// reducer, the socket and the pinned draft all start clean together. Until the
// first send, the composer sits centred under the greeting rather than docked.
/** A single thread's live view: header, messages, and the composer or reader banner. */
function CopilotSession({
  organizationId,
  orgSlug,
  initialThread,
  initialFocus,
  firstName,
  canReadAllThreads,
  onNewChat,
}: CopilotSessionProps) {
  const { state, sendMessage, cancel, reconnect, decideAction } =
    useCopilotSocket({
      organizationId,
      orgSlug,
      initialThread,
    });
  const [draft, setDraft] = useState("");
  const [focusDraft, setFocusDraft] = useState<CopilotEntity[]>(initialFocus);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const { threadId, messages, isTurnActive, closure, error } = state;
  const turns = useMemo(() => groupCopilotTurns(messages), [messages]);
  const isReader = initialThread?.access === CopilotThreadAccess.Reader;
  const isEmpty = messages.length === 0 && !isReader;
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
      ? null
      : deriveSessionTitle(firstUserMessage.text));
  const canRetry =
    !isReader &&
    !isTurnActive &&
    closure === null &&
    messages.at(-1)?.status === CopilotMessageStatus.Failed;
  const viewer: CopilotActionViewer = isReader
    ? {
        access: CopilotThreadAccess.Reader,
        orgSlug,
        authorName: initialThread.authorName,
      }
    : {
        access: CopilotThreadAccess.Author,
        orgSlug,
        actionDecisions: state.actionDecisions,
        onDecide: decideAction,
        onAskAgain: handleAskAgain,
      };

  function handleSend(text: string): void {
    sendMessage(text, focusDraft);
    setFocusDraft([]);
  }

  function handleRetry(): void {
    if (lastUserMessage === undefined) return;
    sendMessage(lastUserMessage.text, lastUserMessage.focus);
  }

  function handleAskAgain(preview: CopilotActionPreview): void {
    setDraft(buildCopilotActionRetryPrompt(preview));
    composerRef.current?.focus();
  }

  function handleRemoveFocus(entity: CopilotEntity): void {
    setFocusDraft((draft) =>
      draft.filter(
        (pinned) => !(pinned.kind === entity.kind && pinned.id === entity.id),
      ),
    );
  }

  const composer = (
    <div className="flex flex-col gap-2">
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
          draft={draft}
          onDraftChange={setDraft}
          textareaRef={composerRef}
          focus={focusDraft}
          onRemoveFocus={handleRemoveFocus}
          isTurnActive={isTurnActive}
          isDisabled={closure !== null}
          onSend={handleSend}
          onCancel={cancel}
        />
      )}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <CopilotHeader
        organizationId={organizationId}
        orgSlug={orgSlug}
        title={title}
        currentThreadId={threadId}
        canReadAllThreads={canReadAllThreads}
        canStartNewChat={messages.length > 0}
        onNewChat={onNewChat}
      />
      {isEmpty ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 sm:px-6">
          <div className="w-full max-w-3xl">
            <CopilotEmptyState
              firstName={firstName}
              pinnedEntity={focusDraft[0] ?? null}
              onPickStarter={handleSend}
            >
              {composer}
            </CopilotEmptyState>
          </div>
        </div>
      ) : (
        <>
          <CopilotMessageList
            turns={turns}
            error={error}
            canRetry={canRetry}
            onRetry={handleRetry}
            viewer={viewer}
          />
          <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6">
            {composer}
          </div>
        </>
      )}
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
      firstName={props.firstName}
      canReadAllThreads={props.canReadAllThreads}
      onNewChat={handleNewChat}
    />
  );
}
