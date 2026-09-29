"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useState } from "react";
import { useEventStream } from "@/hooks/use-event-stream";
import {
  AssessmentProvisioningStreamEvent,
  AssessmentProvisioningStreamState,
} from "@/lib/enums/assessments";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import { buildAssessmentProvisioningStreamRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import {
  type AssessmentProvisioningProgress,
  type AssessmentProvisioningStreamMessage,
  assessmentProvisioningStreamMessageSchema,
} from "@/lib/schemas";
import type {
  AssessmentProvisioningFeed,
  UseAssessmentProvisioningFeed,
  UseAssessmentProvisioningFeedInput,
} from "@/lib/types/assessments";
import type { EventStreamClientEvent } from "@/lib/types/event-stream";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Holds a hook rather than data so the dev demo can stand in a simulation, as
// CandidateAssessmentActionsContext does for actions. The value never changes
// over a screen's life, so the hook called through it is always the same one.
/** The hook the repository setup screen follows its run with. */
export const AssessmentProvisioningFeedContext =
  createContext<UseAssessmentProvisioningFeed>(
    useLiveAssessmentProvisioningFeed,
  );

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Settling only refreshes the route: the server re-reads the row and swaps this
// screen for the next one, so the stream never has to describe what comes after.
/** Follow a provisioning run over the server's progress stream until it settles. */
export function useLiveAssessmentProvisioningFeed({
  assessmentId,
}: UseAssessmentProvisioningFeedInput): AssessmentProvisioningFeed {
  const router = useRouter();
  const [progress, setProgress] =
    useState<AssessmentProvisioningProgress | null>(null);
  const [streamState, setStreamState] = useState(
    AssessmentProvisioningStreamState.Open,
  );

  // Stable, so a re-render does not tear the stream down and open another.
  const handleStreamEvent = useCallback(
    (event: EventStreamClientEvent<AssessmentProvisioningStreamMessage>) => {
      if (event.kind !== EventStreamClientEventKind.Message) {
        // The done frame follows a settled one, which must not read as a stall.
        setStreamState((current) =>
          current === AssessmentProvisioningStreamState.Open
            ? AssessmentProvisioningStreamState.Stalled
            : current,
        );
        return;
      }
      if (event.data.event === AssessmentProvisioningStreamEvent.Progress) {
        setProgress(event.data.progress);
        return;
      }
      setStreamState(AssessmentProvisioningStreamState.Settled);
      router.refresh();
    },
    [router],
  );

  useEventStream({
    url:
      streamState === AssessmentProvisioningStreamState.Open
        ? buildAssessmentProvisioningStreamRoute({ assessmentId })
        : null,
    schema: assessmentProvisioningStreamMessageSchema,
    onEvent: handleStreamEvent,
  });

  return {
    progress,
    isStalled: streamState === AssessmentProvisioningStreamState.Stalled,
    reconnect: () => setStreamState(AssessmentProvisioningStreamState.Open),
  };
}

/** The repository setup screen's view of its provisioning run: live, unless the dev demo simulates it. */
export function useAssessmentProvisioningFeed(
  input: UseAssessmentProvisioningFeedInput,
): AssessmentProvisioningFeed {
  const useFeed = useContext(AssessmentProvisioningFeedContext);
  return useFeed(input);
}
