"use client";

import {
  Fragment,
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { ArrowClockwise, ArrowDown, Plus } from "@phosphor-icons/react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { useRouter } from "next/navigation";
import {
  type StickToBottomInstance,
  useStickToBottom,
} from "use-stick-to-bottom";
import { CopilotComposer } from "@/app/org/[orgSlug]/copilot/components/copilot-composer";
import { CopilotFocusStarters } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-starters";
import { CopilotGreeting } from "@/app/org/[orgSlug]/copilot/components/copilot-greeting";
import { CopilotHeader } from "@/app/org/[orgSlug]/copilot/components/copilot-header";
import { CopilotReaderBanner } from "@/app/org/[orgSlug]/copilot/components/copilot-reader-banner";
import { CopilotTurn } from "@/app/org/[orgSlug]/copilot/components/copilot-turn";
import { CopilotEntityLinksContext } from "@/hooks/use-copilot-entity-links";
import { useCopilotSocket } from "@/hooks/use-copilot-socket";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { useNow } from "@/hooks/use-now";
import {
  COPILOT_FOCUS_MAX_REFS,
  COPILOT_TAB_LIMIT,
} from "@/lib/constants/copilot";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import {
  CopilotMessagePayloadKind,
  CopilotTabKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import { buildCopilotActionRetryPrompt } from "@/lib/helpers/copilot/build-copilot-action-retry-prompt";
import { buildCopilotTabs } from "@/lib/helpers/copilot/build-copilot-tabs";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import { toCopilotDaySeparatorLabels } from "@/lib/helpers/copilot/to-copilot-day-separator-labels";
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
  CopilotEntityLinks,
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
  /** The signed-in member, who alone may delete their threads. */
  viewerUserId: string;
};

type CopilotSessionProps = CopilotConversationProps & {
  onNewChat: () => void;
};

type CopilotMessageListProps = {
  turns: CopilotTurnView[];
  isTurnActive: boolean;
  /** Set while the author may ask the thread's last question again. */
  onResend: (() => void) | null;
  viewer: CopilotActionViewer;
  /** Turns on screen when the session opened; only later ones animate in. */
  mountedTurnCount: number;
  scrollRef: StickToBottomInstance["scrollRef"];
  contentRef: StickToBottomInstance["contentRef"];
  isAtBottom: boolean;
  onJumpToLatest: () => void;
};

type DaySeparatorProps = {
  label: string;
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

// Moves the composer from the new chat's centre to its dock on the first send.
const COMPOSER_DOCK_TRANSITION: Transition = {
  type: "spring",
  bounce: 0,
  duration: 0.35,
};

const SKELETON_TURNS: readonly SkeletonTurn[] = [
  { questionWidth: "w-2/5", answerWidths: ["w-full", "w-11/12", "w-3/5"] },
  { questionWidth: "w-1/3", answerWidths: ["w-full", "w-4/5"] },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A thin rule naming the day the turns below it were sent. */
function DaySeparator({ label }: DaySeparatorProps) {
  return (
    <div
      role="separator"
      aria-label={label}
      className="flex items-center gap-3 text-xs text-muted-foreground"
    >
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

// Keyed by position: a thread only ever appends turns, and an ordinal key would
// remount the live turn when the server's row replaces the optimistic one.
/** The scrolling message column, following the newest row until the reader scrolls up. */
function CopilotMessageList({
  turns,
  isTurnActive,
  onResend,
  viewer,
  mountedTurnCount,
  scrollRef,
  contentRef,
  isAtBottom,
  onJumpToLatest,
}: CopilotMessageListProps) {
  const lastIndex = turns.length - 1;
  const now = useNow();
  const timeZone = useLocalTimeZone();
  // No reader clock before mount, so separators wait for it rather than render
  // in the server's zone and then jump.
  const dayLabels = useMemo(
    () =>
      now === null || timeZone === null
        ? []
        : toCopilotDaySeparatorLabels({
            sentAts: turns.map((turn) => turn.user.sentAt),
            now,
            timeZone,
          }),
    [turns, now, timeZone],
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div
          ref={contentRef}
          className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6"
        >
          {turns.map((turn, index) => {
            const dayLabel = dayLabels[index] ?? null;
            return (
              <Fragment key={index}>
                {dayLabel !== null && <DaySeparator label={dayLabel} />}
                <CopilotTurn
                  turn={turn}
                  onResend={index === lastIndex ? onResend : null}
                  isLive={isTurnActive && index === lastIndex}
                  viewer={viewer}
                  animateEntrance={index >= mountedTurnCount}
                />
              </Fragment>
            );
          })}
        </div>
      </div>
      {!isAtBottom && (
        <Button
          variant="outline"
          size="sm"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 cursor-pointer rounded-full shadow-sm"
          onClick={onJumpToLatest}
        >
          <ArrowDown />
          Jump to latest
        </Button>
      )}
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
                className={cn(
                  "h-11 self-end rounded-2xl rounded-br-md",
                  turn.questionWidth,
                )}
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
// first send, the composer sits centred between the greeting and the starters.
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
  viewerUserId,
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
  const prefersReducedMotion = useReducedMotion();
  const { scrollRef, contentRef, scrollToBottom, isAtBottom } =
    useStickToBottom({ initial: "instant", resize: "smooth" });

  const { threadId, messages, isTurnActive, closure } = state;
  const turns = useMemo(() => groupCopilotTurns(messages), [messages]);
  const [mountedTurnCount] = useState(turns.length);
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
  const canResend = !isReader && !isTurnActive && closure === null;

  // Stable across streamed frames, so the memoised settled turns skip them.
  const handleResend = useCallback((): void => {
    if (lastUserMessage === undefined) return;
    sendMessage(lastUserMessage.text, lastUserMessage.focus);
    void scrollToBottom();
  }, [lastUserMessage, sendMessage, scrollToBottom]);

  const handleAskAgain = useCallback((preview: CopilotActionPreview): void => {
    setDraft(buildCopilotActionRetryPrompt(preview));
    composerRef.current?.focus();
  }, []);

  const entityLinks = useMemo(
    (): CopilotEntityLinks => ({
      orgSlug,
      targets: state.entityTargets,
      citations: state.citationTargets,
    }),
    [orgSlug, state.entityTargets, state.citationTargets],
  );
  const viewer = useMemo(
    (): CopilotActionViewer =>
      isReader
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
          },
    [
      isReader,
      initialThread,
      orgSlug,
      state.actionDecisions,
      decideAction,
      handleAskAgain,
    ],
  );

  function handleOpenThread(nextThreadId: string): void {
    if (nextThreadId === threadId) return;
    setSwitchTargetThreadId(nextThreadId);
    startSwitching(() => {
      router.push(
        buildCopilotThreadRoute({ slug: orgSlug, threadId: nextThreadId }),
      );
    });
  }

  // A send always follows the new message down, even from far up the history.
  function handleSend(text: string): void {
    sendMessage(text, focusDraft);
    setFocusDraft([]);
    void scrollToBottom();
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
        viewerUserId={viewerUserId}
        canStartNewChat={messages.length > 0}
        onNewChat={onNewChat}
        onOpenThread={handleOpenThread}
      />
      {switchingToThreadId !== null ? (
        <CopilotThreadSkeleton />
      ) : (
        <>
          {isEmpty ? (
            <div className="flex min-h-0 flex-1 flex-col justify-end px-4 pt-6 pb-5 sm:px-6">
              <div className="mx-auto w-full max-w-3xl">
                <CopilotGreeting
                  firstName={firstName}
                  pinnedEntity={focusDraft[0] ?? null}
                />
              </div>
            </div>
          ) : (
            <CopilotEntityLinksContext value={entityLinks}>
              <CopilotMessageList
                turns={turns}
                isTurnActive={isTurnActive}
                onResend={canResend ? handleResend : null}
                viewer={viewer}
                mountedTurnCount={mountedTurnCount}
                scrollRef={scrollRef}
                contentRef={contentRef}
                isAtBottom={isAtBottom}
                onJumpToLatest={() => void scrollToBottom()}
              />
            </CopilotEntityLinksContext>
          )}
          {/* One slot in both states, so the first send glides it to the dock and the
              textarea never remounts or loses focus. */}
          <motion.div
            layout="position"
            layoutDependency={isEmpty}
            transition={
              prefersReducedMotion
                ? REDUCED_MOTION_TRANSITION
                : COMPOSER_DOCK_TRANSITION
            }
            className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6"
          >
            {composer}
          </motion.div>
          {isEmpty && (
            <div className="flex min-h-0 flex-1 flex-col px-4 pt-1 pb-6 sm:px-6">
              <div className="mx-auto w-full max-w-3xl">
                <CopilotFocusStarters
                  pinnedEntity={focusDraft[0] ?? null}
                  onPickStarter={handleSend}
                />
              </div>
            </div>
          )}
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
      viewerUserId={props.viewerUserId}
      onNewChat={handleNewChat}
    />
  );
}
