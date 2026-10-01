"use client";

import { differenceInSeconds } from "date-fns";
import { useEffect, useState } from "react";
import {
  SIMULATION_ASSESSMENT_DEMO_CAPTIONS,
  SIMULATION_ASSESSMENT_DEMO_CONNECT_MS,
  SIMULATION_ASSESSMENT_DEMO_RECONNECT_MS,
  SIMULATION_ASSESSMENT_DEMO_SPEAKING_MS,
} from "@/lib/constants/simulation-assessment-demo";
import type { SimulationAssessmentDemoCall } from "@/lib/enums/simulation-assessment-demo";
import {
  SimulationCallEndReason,
  SimulationCallStatus,
} from "@/lib/enums/simulations";
import { buildSimulationDemoCallState } from "@/lib/helpers/simulation-assessment-demo/build-simulation-demo-call-state";
import type {
  SimulationCallController,
  SimulationCallLiveState,
  SimulationCallState,
} from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseSimulationDemoCallControllerInput = {
  /** The call state the demo opens on. */
  call: SimulationAssessmentDemoCall;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Talks to no provider and opens no microphone: each move is a timer, so every
// state the panel renders can be walked without a call runtime.
/** A scripted simulation call for the dev demo, with canned caller lines. */
export function useSimulationDemoCallController({
  call,
}: UseSimulationDemoCallControllerInput): SimulationCallController {
  const [state, setState] = useState<SimulationCallState>(() =>
    buildSimulationDemoCallState({ call, now: new Date() }),
  );
  const status = state.status;
  const liveConnectedAtMs =
    state.status === SimulationCallStatus.Live
      ? state.connectedAt.getTime()
      : null;

  // The external system is the timer standing in for the provider's handshake.
  useEffect(() => {
    if (status !== SimulationCallStatus.Connecting) return;
    const timeoutId = window.setTimeout(
      () =>
        setState({
          status: SimulationCallStatus.Live,
          connectedAt: new Date(),
          isMuted: false,
          isCallerSpeaking: false,
          captions: [],
          microphone: null,
        }),
      SIMULATION_ASSESSMENT_DEMO_CONNECT_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [status]);

  // The external system is the timer standing in for the dropped connection coming back.
  useEffect(() => {
    if (status !== SimulationCallStatus.Reconnecting) return;
    const timeoutId = window.setTimeout(
      () =>
        setState((current) =>
          current.status === SimulationCallStatus.Reconnecting
            ? {
                status: SimulationCallStatus.Live,
                connectedAt: current.connectedAt,
                isMuted: false,
                isCallerSpeaking: false,
                captions: current.captions,
                microphone: null,
              }
            : current,
        ),
      SIMULATION_ASSESSMENT_DEMO_RECONNECT_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [status]);

  // The external system is the caller's script, timed from when the call connected:
  // each line is spoken for a moment before its caption lands.
  useEffect(() => {
    if (liveConnectedAtMs === null) return;
    const elapsedMs = Date.now() - liveConnectedAtMs;
    const updateLive = (
      update: (live: SimulationCallLiveState) => SimulationCallLiveState,
    ) =>
      setState((current) =>
        current.status === SimulationCallStatus.Live
          ? update(current)
          : current,
      );
    const timeoutIds = SIMULATION_ASSESSMENT_DEMO_CAPTIONS.filter(
      (caption) => caption.atMs > elapsedMs,
    ).flatMap((caption) => [
      window.setTimeout(
        () => updateLive((live) => ({ ...live, isCallerSpeaking: true })),
        Math.max(
          0,
          caption.atMs - SIMULATION_ASSESSMENT_DEMO_SPEAKING_MS - elapsedMs,
        ),
      ),
      window.setTimeout(
        () =>
          updateLive((live) => ({
            ...live,
            isCallerSpeaking: false,
            captions: [...live.captions, caption],
          })),
        caption.atMs - elapsedMs,
      ),
    ]);
    return () => {
      for (const timeoutId of timeoutIds) window.clearTimeout(timeoutId);
    };
  }, [liveConnectedAtMs]);

  return {
    state,
    answer: () => {
      if (state.status === SimulationCallStatus.Idle) {
        setState({ status: SimulationCallStatus.Connecting });
      }
    },
    hangUp: () => {
      if (
        state.status === SimulationCallStatus.Live ||
        state.status === SimulationCallStatus.Reconnecting
      ) {
        setState({
          status: SimulationCallStatus.Ended,
          reason: SimulationCallEndReason.CandidateHungUp,
          durationSeconds: differenceInSeconds(new Date(), state.connectedAt),
        });
      }
    },
    toggleMute: () =>
      setState((current) =>
        current.status === SimulationCallStatus.Live
          ? { ...current, isMuted: !current.isMuted }
          : current,
      ),
    retry: () => {
      if (state.status === SimulationCallStatus.Failed && state.canRetry) {
        setState({ status: SimulationCallStatus.Connecting });
      }
    },
    rejoin: () => {
      if (state.status === SimulationCallStatus.Superseded) {
        setState({ status: SimulationCallStatus.Connecting });
      }
    },
    // No relay to tell: the demo records nothing.
    reportCaptions: () => {},
  };
}
