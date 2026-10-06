"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { mintAssessmentActivityStreamToken } from "@/app/dashboard/actions";
import {
  ASSESSMENT_ACTIVITY_POLL_INTERVAL_MS,
  ASSESSMENT_ACTIVITY_RECONNECT_BASE_MS,
  ASSESSMENT_ACTIVITY_RECONNECT_JITTER_RATIO,
  ASSESSMENT_ACTIVITY_RECONNECT_MAX_MS,
  ASSESSMENT_ACTIVITY_SAFETY_REFRESH_MS,
  ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE,
} from "@/lib/constants/assessment-activity";
import {
  AssessmentActivityStreamEvent,
  AssessmentActivityStreamStatus,
  LiveActivityMode,
} from "@/lib/enums/assessment-activity";
import { EventStreamReadOutcomeKind } from "@/lib/enums/event-stream";
import { resolveLiveActivityMode } from "@/lib/helpers/assessment-activity/resolve-live-activity-mode";
import { readEventStream } from "@/lib/helpers/event-stream/read-event-stream";
import { assessmentActivityStreamMessageSchema } from "@/lib/schemas";
import { useAssessmentSubmissionStore } from "@/stores/assessment-submission-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseLiveAssessmentActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The token expired or was refused: mint a fresh one and try again. */
const UNAUTHORIZED_STATUS = 401;

/** The assessment no longer streams, most likely because the attempt ended. */
const FORBIDDEN_STATUS = 403;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function subscribeToVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

// Jitter on the ceiling side only, so tabs woken together do not all reconnect
// in the same millisecond.
/** How long to wait before the next reconnect attempt. */
function toReconnectDelayMs(attempt: number): number {
  const backoff = Math.min(
    ASSESSMENT_ACTIVITY_RECONNECT_BASE_MS * 2 ** attempt,
    ASSESSMENT_ACTIVITY_RECONNECT_MAX_MS,
  );
  return (
    backoff * (1 + Math.random() * ASSESSMENT_ACTIVITY_RECONNECT_JITTER_RATIO)
  );
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The input is one stable id on purpose: every refresh re-renders the page with
// new props, and if any reached the stream effect, a refresh would reopen the
// stream, whose `ready` frame would refresh again, forever.
/** Soft-refresh the candidate's assessment page whenever its activity changes, without a reload. */
export function useLiveAssessmentActivity({
  assessmentId,
}: UseLiveAssessmentActivityInput): void {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [streamStatus, setStreamStatus] = useState(
    AssessmentActivityStreamStatus.Connecting,
  );
  // Bumped on every refresh, so the poll and safety timers re-arm from it.
  const [refreshGeneration, setRefreshGeneration] = useState(0);
  const isRefreshingRef = useRef(false);
  const hasPendingTriggerRef = useRef(false);
  const hasActivatedRef = useRef(false);

  const isVisible = useSyncExternalStore(
    subscribeToVisibility,
    () => document.visibilityState === "visible",
    () => false,
  );
  const isPaused = useAssessmentSubmissionStore(
    (state) => state.submittingAssessmentId === assessmentId,
  );
  const isActive = isVisible && !isPaused;
  const mode = resolveLiveActivityMode({ isVisible, isPaused, streamStatus });

  // One refresh at a time: a trigger during one only marks that another is owed,
  // so a burst never stacks re-reads and its last change is never dropped.
  const requestRefresh = useEffectEvent(() => {
    if (!isActive) return;
    if (isRefreshingRef.current) {
      hasPendingTriggerRef.current = true;
      return;
    }
    isRefreshingRef.current = true;
    setRefreshGeneration((generation) => generation + 1);
    startRefresh(() => router.refresh());
  });

  // The external system is the router's refresh, settled when its transition is.
  useEffect(() => {
    if (isRefreshing) return;
    isRefreshingRef.current = false;
    if (!hasPendingTriggerRef.current) return;
    hasPendingTriggerRef.current = false;
    requestRefresh();
  }, [isRefreshing, refreshGeneration]);

  // The external system is the timer: a 10s poll while the stream is not open,
  // a 60s safety refresh while it is, because publishing is best-effort.
  useEffect(() => {
    if (mode === LiveActivityMode.Idle) return;
    const timeoutId = window.setTimeout(
      () => requestRefresh(),
      mode === LiveActivityMode.Streaming
        ? ASSESSMENT_ACTIVITY_SAFETY_REFRESH_MS
        : ASSESSMENT_ACTIVITY_POLL_INTERVAL_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [mode, refreshGeneration]);

  // The external system is the activity stream, held only while the page is
  // visible and no submission is playing out.
  useEffect(() => {
    if (!isActive) return;

    // Mount needs no refresh, as the page was just rendered and `ready` covers
    // the gap. Coming back from hidden does: the candidate wants current numbers.
    if (hasActivatedRef.current) requestRefresh();
    hasActivatedRef.current = true;

    let isCancelled = false;
    let attempt = 0;
    let hasRetriedUnauthorized = false;
    let connection: AbortController | null = null;
    let retryTimer: number | undefined;

    function scheduleRetry(): void {
      setStreamStatus(AssessmentActivityStreamStatus.Down);
      retryTimer = window.setTimeout(
        () => void connect(),
        toReconnectDelayMs(attempt),
      );
      attempt += 1;
    }

    // Minted on every connect: the token only gates opening, so a reconnect
    // after it expired needs a fresh one, never a failure.
    async function connect(): Promise<void> {
      retryTimer = undefined;
      const access = await mintAssessmentActivityStreamToken({ assessmentId });
      if (isCancelled) return;
      if (!access.ok) {
        if (access.error.code === ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE) {
          setStreamStatus(AssessmentActivityStreamStatus.Forbidden);
          return;
        }
        scheduleRetry();
        return;
      }

      connection = new AbortController();
      const outcome = await readEventStream({
        url: access.data.streamUrl,
        headers: { Authorization: `Bearer ${access.data.token}` },
        schema: assessmentActivityStreamMessageSchema,
        signal: connection.signal,
        onMessage: ({ data }) => {
          if (data.event === AssessmentActivityStreamEvent.Ready) {
            attempt = 0;
            hasRetriedUnauthorized = false;
            setStreamStatus(AssessmentActivityStreamStatus.Open);
          }
          requestRefresh();
        },
      });
      if (isCancelled || outcome.kind === EventStreamReadOutcomeKind.Aborted) {
        return;
      }

      const status =
        outcome.kind === EventStreamReadOutcomeKind.Failed
          ? outcome.status
          : null;
      if (status === UNAUTHORIZED_STATUS && !hasRetriedUnauthorized) {
        hasRetriedUnauthorized = true;
        void connect();
        return;
      }
      // Polling carries on, so the next re-read brings the receipt and unmounts this.
      if (status === FORBIDDEN_STATUS) {
        setStreamStatus(AssessmentActivityStreamStatus.Forbidden);
        return;
      }
      scheduleRetry();
    }

    // Back online, a dropped stream is worth retrying now, not after the backoff.
    function handleOnline(): void {
      if (retryTimer === undefined) return;
      window.clearTimeout(retryTimer);
      void connect();
    }

    void connect();
    window.addEventListener("online", handleOnline);
    return () => {
      isCancelled = true;
      connection?.abort();
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", handleOnline);
      setStreamStatus(AssessmentActivityStreamStatus.Connecting);
    };
  }, [assessmentId, isActive]);
}
