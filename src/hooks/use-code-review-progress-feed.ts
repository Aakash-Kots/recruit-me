"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useEventStream } from "@/hooks/use-event-stream";
import {
  CodeReviewProgressStreamEvent,
  CodeReviewProgressStreamState,
} from "@/lib/enums/code-review";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import { buildEvalRunProgressStreamRoute } from "@/lib/helpers/routes/build-eval-run-route";
import {
  type CodeReviewProgressStreamMessage,
  type CodeReviewProgressView,
  codeReviewProgressStreamMessageSchema,
} from "@/lib/schemas";
import type {
  CodeReviewProgressFeed,
  UseCodeReviewProgressFeedInput,
} from "@/lib/types/code-review";
import type { EventStreamClientEvent } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The server ends each stream after a few minutes; a stream that ends without
// settling is reopened, but only for a visible tab, so a background tab stops polling.
/** Follow a code review's live progress over the server's stream until the run settles. */
export function useCodeReviewProgressFeed({
  runId,
}: UseCodeReviewProgressFeedInput): CodeReviewProgressFeed {
  const router = useRouter();
  const [progress, setProgress] = useState<CodeReviewProgressView | null>(null);
  const [streamState, setStreamState] = useState(
    CodeReviewProgressStreamState.Open,
  );
  const [connection, setConnection] = useState(0);
  const [isReopenDue, setIsReopenDue] = useState(false);
  // The done frame lands in the same read as a settled one, before state updates.
  const hasSettledRef = useRef(false);

  // Stable, so a re-render does not tear the stream down and open another.
  const handleStreamEvent = useCallback(
    (event: EventStreamClientEvent<CodeReviewProgressStreamMessage>) => {
      if (event.kind === EventStreamClientEventKind.Failed) {
        setStreamState((current) =>
          current === CodeReviewProgressStreamState.Open
            ? CodeReviewProgressStreamState.Stalled
            : current,
        );
        return;
      }
      if (event.kind === EventStreamClientEventKind.Completed) {
        if (hasSettledRef.current) return;
        if (document.visibilityState === "visible") {
          setConnection((current) => current + 1);
        } else {
          setIsReopenDue(true);
        }
        return;
      }
      if (event.data.event === CodeReviewProgressStreamEvent.Progress) {
        setProgress(event.data.progress);
        return;
      }
      hasSettledRef.current = true;
      setStreamState(CodeReviewProgressStreamState.Settled);
      router.refresh();
    },
    [router],
  );

  // The external system is the document's visibility, which a due reopen waits on.
  useEffect(() => {
    if (!isReopenDue) return;
    const reopenWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      setIsReopenDue(false);
      setConnection((current) => current + 1);
    };
    document.addEventListener("visibilitychange", reopenWhenVisible);
    return () =>
      document.removeEventListener("visibilitychange", reopenWhenVisible);
  }, [isReopenDue]);

  useEventStream({
    url:
      streamState === CodeReviewProgressStreamState.Open && !isReopenDue
        ? buildEvalRunProgressStreamRoute({ runId, connection })
        : null,
    schema: codeReviewProgressStreamMessageSchema,
    onEvent: handleStreamEvent,
  });

  return {
    progress,
    isStalled: streamState === CodeReviewProgressStreamState.Stalled,
    reconnect: () => setStreamState(CodeReviewProgressStreamState.Open),
  };
}
