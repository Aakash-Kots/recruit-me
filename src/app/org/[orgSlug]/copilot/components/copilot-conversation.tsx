"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowClockwise, Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { CopilotComposer } from "@/app/org/[orgSlug]/copilot/components/copilot-composer";
import { CopilotEmptyState } from "@/app/org/[orgSlug]/copilot/components/copilot-empty-state";
import { CopilotHeader } from "@/app/org/[orgSlug]/copilot/components/copilot-header";
import { CopilotReaderBanner } from "@/app/org/[orgSlug]/copilot/components/copilot-reader-banner";
import { CopilotTurn } from "@/app/org/[orgSlug]/copilot/components/copilot-turn";
import { useCopilotSocket } from "@/hooks/use-copilot-socket";
import {
  COPILOT_FOCUS_MAX_REFS,
  COPILOT_TAB_LIMIT,
} from "@/lib/constants/copilot";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotTabKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import { buildCopilotActionRetryPrompt } from "@/lib/helpers/copilot/build-copilot-action-retry-prompt";
import { buildCopilotTabs } from "@/lib/helpers/copilot/build-copilot-tabs";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import {
  buildCopilotRoute,
  buildCopilotThreadRoute,
} from "@/lib/helpers/routes/build-org-route";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import type { CopilotActionPreview, CopilotEntity } from "@/lib/schemas";
import type {
  CopilotActionViewer,
  CopilotConnectionClosure,
  CopilotCurrentTab,
  CopilotThreadSummary,
  CopilotTurnView,
  CopilotUserMessageView,
  LoadedCopilotThread,
} from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotConversationProps = {
  organizationId: string;
  orgSlug: string;
  /** Named by the @ picker when nothing matches. */
  workspaceName: string;
  /** The thread the URL named, or null on a fresh `/copilot`. */
  initialThread: LoadedCopilotThread | null;
  /** Chips resolved from a `?focus=` deep link, pinned to the first message. */
  initialFocus: CopilotEntity[];
  /** The viewer's most recently active threads, shown as header tabs. */
  recentThreads: CopilotThreadSummary[];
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
  isTurnActive: boolean;
  error: string | null;
  canRetry: boolean;
  onRetry: () => void;
  viewer: CopilotActionViewer;
};

/** One placeholder exchange: the question bubble's width and each answer line's. */
type SkeletonTurn = {
  questionWidth: string;
  answerWidths: readonly string[];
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

const SKELETON_TURNS: readonly SkeletonTurn[] = [
  { questionWidth: "w-2/5", answerWidths: ["w-full", "w-11/12", "w-3/5"] },
  { questionWidth: "w-1/3", answerWidths: ["w-full", "w-4/5"] },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The scrolling message column, pinned to the newest row while the reader is at the bottom. */
function CopilotMessageList({
  turns,
  isTurnActive,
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
            isLive={isTurnActive && index === turns.length - 1}
            viewer={viewer}
          />
        ))}
      </div>
    </div>
  );
}

/** Stand-in messages and composer while a switched-to thread's page loads. */
function CopilotThreadSkeleton() {
  return (
    <>
      <div
        aria-busy="true"
        aria-label="Loading chat"
        className="min-h-0 flex-1 overflow-hidden"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6">
          {SKELETON_TURNS.map((turn, turnIndex) => (
            <div key={turnIndex} className="flex flex-col gap-4">
              <Skeleton
                className={cn("h-9 self-end rounded-lg", turn.questionWidth)}
              />
              <div className="flex flex-col gap-2">
                {turn.answerWidths.map((width, lineIndex) => (
                  <Skeleton key={lineIndex} className={cn("h-4", width)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6">
        <Skeleton className="h-17.5 w-full rounded-xl" />
      </div>
    </>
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
// Switching threads shows the target as open at once; the page that lands
// remounts the panel, which ends the switch.
/** A single thread's live view: header, messages, and the composer or reader banner. */
function CopilotSession({
  organizationId,
  orgSlug,
  workspaceName,
  initialThread,
  initialFocus,
  recentThreads,
  firstName,
  canReadAllThreads,
  onNewChat,
}: CopilotSessionProps) {
  const router = useRouter();
  const [switchTargetThreadId, setSwitchTargetThreadId] = useState<
    string | null
  >(null);
  const [isSwitching, startSwitching] = useTransition();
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
  const currentTab: CopilotCurrentTab =
    threadId === null || title === null
      ? { kind: CopilotTabKind.Draft, title }
      : {
          kind: CopilotTabKind.Thread,
          threadId,
          title,
          createdAt: initialThread?.createdAt ?? null,
          isReader,
        };
  const switchingToThreadId = isSwitching ? switchTargetThreadId : null;
  const tabs = buildCopilotTabs({
    recentThreads,
    current: currentTab,
    limit: COPILOT_TAB_LIMIT,
    switchingToThreadId,
  });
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

  function handleOpenThread(nextThreadId: string): void {
    if (nextThreadId === threadId) return;
    setSwitchTargetThreadId(nextThreadId);
    startSwitching(() => {
      router.push(
        buildCopilotThreadRoute({ slug: orgSlug, threadId: nextThreadId }),
      );
    });
  }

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

  function handleAddFocus(entity: CopilotEntity): void {
    setFocusDraft((draft) =>
      draft.length >= COPILOT_FOCUS_MAX_REFS ||
      draft.some(
        (pinned) => toCopilotEntityKey(pinned) === toCopilotEntityKey(entity),
      )
        ? draft
        : [...draft, entity],
    );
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
          organizationId={organizationId}
          workspaceName={workspaceName}
          draft={draft}
          onDraftChange={setDraft}
          textareaRef={composerRef}
          focus={focusDraft}
          onAddFocus={handleAddFocus}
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
        tabs={tabs}
        currentThreadId={threadId}
        canReadAllThreads={canReadAllThreads}
        canStartNewChat={messages.length > 0}
        onNewChat={onNewChat}
        onOpenThread={handleOpenThread}
      />
      {switchingToThreadId !== null ? (
        <CopilotThreadSkeleton />
      ) : isEmpty ? (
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
            isTurnActive={isTurnActive}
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
      workspaceName={props.workspaceName}
      initialThread={isFirstSession ? props.initialThread : null}
      initialFocus={isFirstSession ? props.initialFocus : []}
      recentThreads={props.recentThreads}
      firstName={props.firstName}
      canReadAllThreads={props.canReadAllThreads}
      onNewChat={handleNewChat}
    />
  );
}
