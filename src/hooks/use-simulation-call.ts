"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { startSimulationCall } from "@/app/dashboard/actions";
import { startSimulationPreviewCall } from "@/app/org/[orgSlug]/actions";
import {
  SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS,
  SIMULATION_CALL_OVER_ERROR_CODES,
  SIMULATION_CALL_RECONNECT_BASE_DELAY_MS,
  SIMULATION_CALL_RECONNECT_JITTER_RATIO,
  SIMULATION_CALL_RECONNECT_MAX_DELAY_MS,
  SIMULATION_CAPTURE_CHUNK_MS,
  SIMULATION_CAPTURE_PROCESSOR_NAME,
  SIMULATION_CAPTURE_SAMPLE_RATE_HZ,
  SIMULATION_CAPTURE_WORKLET_URL,
  SIMULATION_CONNECT_TIMEOUT_MS,
  SIMULATION_MICROPHONE_CONSTRAINTS,
  SIMULATION_PLAYBACK_DRAIN_MAX_MS,
  SIMULATION_PLAYBACK_IDLE_MS,
  SIMULATION_PLAYBACK_PREBUFFER_MS,
  SIMULATION_PLAYBACK_PROCESSOR_NAME,
  SIMULATION_PLAYBACK_SAMPLE_RATE_HZ,
  SIMULATION_PLAYBACK_WORKLET_URL,
} from "@/lib/constants/simulations";
import {
  SimulationCallClientFrameKind,
  SimulationCallCloseCode,
  SimulationCallErrorCode,
  SimulationCallFailureCode,
  SimulationCallServerFrameKind,
  SimulationCallStatus,
  SimulationConversationPurpose,
  SimulationPlaybackMessageKind,
} from "@/lib/enums/simulations";
import {
  type SimulationCallClientFrame,
  type SimulationCallServerFrame,
  simulationCallServerFrameSchema,
} from "@/lib/schemas";
import { toSimulationCallSocketUrl } from "@/lib/helpers/simulations/to-simulation-call-socket-url";
import type { ActionResult } from "@/lib/types/api";
import type {
  SimulationCallAccess,
  SimulationCallRuntime,
  SimulationCallState,
  SimulationCaptionLine,
  SimulationPlaybackCommand,
  SimulationPlaybackReport,
  SimulationTestCallToolCall,
  UseSimulationCallInput,
} from "@/lib/types/simulations";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The audio graph one call runs on: the mic into the capture worklet, the caller out of playback. */
type SimulationAudioEngine = {
  context: AudioContext;
  /** False when the context is the recording's call mix, which outlives the call. */
  ownsContext: boolean;
  microphone: MediaStream;
  /** False when the mic is the recording's, which outlives the call. */
  ownsMicrophone: boolean;
  microphoneSource: MediaStreamAudioSourceNode;
  capture: AudioWorkletNode;
  playback: AudioWorkletNode;
};

type OpenAudioEngineInput = {
  purpose: SimulationConversationPurpose;
  /** A context made in the answering click, so a strict browser lets it play. */
  primedContext: AudioContext | null;
  onCaptured: (pcm: ArrayBuffer) => void;
  onPlaybackReport: (report: SimulationPlaybackReport) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The server frame a socket sent, or null when it was not even JSON. */
function parseFrame(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

// Jittered upwards only, as the copilot's is, so tabs woken together spread out.
/** How long to wait before the next redial of a dropped call. */
function toRedialDelayMs(attempt: number): number {
  const backoff = Math.min(
    SIMULATION_CALL_RECONNECT_BASE_DELAY_MS * 2 ** attempt,
    SIMULATION_CALL_RECONNECT_MAX_DELAY_MS,
  );
  return backoff * (1 + Math.random() * SIMULATION_CALL_RECONNECT_JITTER_RATIO);
}

/** Send a control frame, if the socket is open to take it. */
function sendFrame(socket: WebSocket | null, frame: SimulationCallClientFrame) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
}

/** Post a command to the playback worklet, handing over any audio buffer. */
function postPlayback(
  engine: SimulationAudioEngine,
  command: SimulationPlaybackCommand,
) {
  if (command.kind === SimulationPlaybackMessageKind.Audio) {
    engine.playback.port.postMessage(command, [command.pcm]);
    return;
  }
  engine.playback.port.postMessage(command);
}

/** The captions a call state carries, or none before the call went live. */
function captionsOf(
  state: SimulationCallState,
): readonly SimulationCaptionLine[] {
  return state.status === SimulationCallStatus.Live ||
    state.status === SimulationCallStatus.Reconnecting
    ? state.captions
    : [];
}

// A caption grows as the transcript streams in, so a known id replaces its line.
/** The call state with one caption line added or grown. */
function withCaption(
  state: SimulationCallState,
  line: SimulationCaptionLine,
): SimulationCallState {
  if (
    state.status !== SimulationCallStatus.Live &&
    state.status !== SimulationCallStatus.Reconnecting
  )
    return state;
  const isKnown = state.captions.some((caption) => caption.id === line.id);
  return {
    ...state,
    captions: isKnown
      ? state.captions.map((caption) =>
          caption.id === line.id ? line : caption,
        )
      : [...state.captions, line],
  };
}

// A candidate's call runs in the recording's call mix, so the caller's voice is
// recorded beside theirs; a Test call, or a take without that mix, owns its own.
/** Build the call's audio graph, or null when no microphone could be opened. */
async function openAudioEngine({
  purpose,
  primedContext,
  onCaptured,
  onPlaybackReport,
}: OpenAudioEngineInput): Promise<SimulationAudioEngine | null> {
  const recording = useAssessmentRecordingStore.getState();
  const mix =
    purpose === SimulationConversationPurpose.Assessment
      ? recording.callAudioMix
      : null;
  const recordedMicrophone = mix === null ? null : recording.microphoneStream;

  let microphone = recordedMicrophone;
  if (microphone === null) {
    try {
      microphone = await navigator.mediaDevices.getUserMedia({
        audio: SIMULATION_MICROPHONE_CONSTRAINTS,
      });
    } catch {
      return null;
    }
  }
  const context =
    mix !== null && recordedMicrophone !== null
      ? mix.context
      : (primedContext ?? new AudioContext());

  await Promise.all([
    context.audioWorklet.addModule(SIMULATION_CAPTURE_WORKLET_URL),
    context.audioWorklet.addModule(SIMULATION_PLAYBACK_WORKLET_URL),
  ]);
  const capture = new AudioWorkletNode(
    context,
    SIMULATION_CAPTURE_PROCESSOR_NAME,
    {
      numberOfOutputs: 0,
      processorOptions: {
        targetSampleRate: SIMULATION_CAPTURE_SAMPLE_RATE_HZ,
        chunkMs: SIMULATION_CAPTURE_CHUNK_MS,
      },
    },
  );
  const playback = new AudioWorkletNode(
    context,
    SIMULATION_PLAYBACK_PROCESSOR_NAME,
    {
      numberOfInputs: 0,
      outputChannelCount: [1],
      processorOptions: {
        sourceSampleRate: SIMULATION_PLAYBACK_SAMPLE_RATE_HZ,
        prebufferMs: SIMULATION_PLAYBACK_PREBUFFER_MS,
        idleMs: SIMULATION_PLAYBACK_IDLE_MS,
      },
    },
  );
  capture.port.onmessage = (event: MessageEvent<ArrayBuffer>) =>
    onCaptured(event.data);
  playback.port.onmessage = (event: MessageEvent<SimulationPlaybackReport>) =>
    onPlaybackReport(event.data);

  const microphoneSource = context.createMediaStreamSource(microphone);
  microphoneSource.connect(capture);
  playback.connect(context.destination);
  if (mix !== null && mix.context === context)
    playback.connect(mix.destination);

  return {
    context,
    ownsContext: context !== mix?.context,
    microphone,
    ownsMicrophone: microphone !== recordedMicrophone,
    microphoneSource,
    capture,
    playback,
  };
}

/** Take the call's audio graph apart, closing only what the call itself opened. */
function closeAudioEngine(engine: SimulationAudioEngine) {
  engine.capture.port.onmessage = null;
  engine.playback.port.onmessage = null;
  engine.microphoneSource.disconnect();
  engine.capture.disconnect();
  engine.playback.disconnect();
  if (engine.ownsMicrophone) {
    engine.microphone.getTracks().forEach((track) => track.stop());
  }
  if (engine.ownsContext) void engine.context.close();
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Never optimistic: a call is a live resource, so the state only moves on what
// the relay says. Each answer, retry or rejoin starts one dial loop, which
// redials a dropped socket with a fresh token until the relay's grace runs out.
/** Run one simulation call over the relay: the socket, the audio, and the state the call UI renders. */
export function useSimulationCall(
  input: UseSimulationCallInput,
): SimulationCallRuntime {
  const router = useRouter();
  const [state, setState] = useState<SimulationCallState>({
    status: SimulationCallStatus.Idle,
  });
  const [toolCalls, setToolCalls] = useState<
    readonly SimulationTestCallToolCall[]
  >([]);
  const [failureMessage, setFailureMessage] = useState<string | null>(null);
  // Null until answered; each new value is one dial loop.
  const [dialGeneration, setDialGeneration] = useState<number | null>(null);

  // Refs, because the worklets' callbacks outlive any one dial loop and must
  // read the socket and mute state as they are now.
  const socketRef = useRef<WebSocket | null>(null);
  const engineRef = useRef<SimulationAudioEngine | null>(null);
  const primedContextRef = useRef<AudioContext | null>(null);
  const isMutedRef = useRef(false);
  const isStreamingRef = useRef(false);
  const isCallerSpeakingRef = useRef(false);
  const isEndingRef = useRef(false);
  const currentItemIdRef = useRef("");

  const mintAccess = useEffectEvent(
    (): Promise<ActionResult<SimulationCallAccess>> =>
      input.purpose === SimulationConversationPurpose.Assessment
        ? startSimulationCall({
            assessmentId: input.assessmentId,
            exerciseId: input.exerciseId,
            audioOutput: useAssessmentRecordingStore.getState().audioOutput,
          })
        : startSimulationPreviewCall({
            organizationId: input.organizationId,
            roleAssessmentId: input.roleAssessmentId,
            exercise: input.exercise,
          }),
  );

  // The hub collected the attempt before it said the call ended, so a refresh
  // lands on the receipt; a Test call has no page to move.
  const refreshAfterCallOver = useEffectEvent(() => {
    if (input.purpose === SimulationConversationPurpose.Assessment) {
      router.refresh();
    }
  });

  // A Test call mints a new conversation on every dial, so a redial would
  // reach a stranger rather than the caller who dropped.
  const canResumeCall = useEffectEvent(
    () => input.purpose === SimulationConversationPurpose.Assessment,
  );

  const releaseEngine = useEffectEvent(() => {
    const engine = engineRef.current;
    engineRef.current = null;
    if (engine !== null) closeAudioEngine(engine);
  });

  // Waits for the goodbye to finish playing before the audio goes and the page
  // moves on, so the caller is never cut off mid-word.
  const finishEndedCall = useEffectEvent(() => {
    if (!isEndingRef.current) return;
    isEndingRef.current = false;
    releaseEngine();
    refreshAfterCallOver();
  });

  const handleCaptured = useEffectEvent((pcm: ArrayBuffer) => {
    if (!isStreamingRef.current || isMutedRef.current) return;
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(pcm);
  });

  // The speaking indicator follows what the candidate hears, not when the model
  // finished generating, which can run seconds ahead of playback.
  const handlePlaybackReport = useEffectEvent(
    (report: SimulationPlaybackReport) => {
      switch (report.kind) {
        case SimulationPlaybackMessageKind.Flushed:
          sendFrame(socketRef.current, {
            kind: SimulationCallClientFrameKind.PlaybackMark,
            itemId: report.itemId,
            playedMs: report.playedMs,
          });
          return;
        case SimulationPlaybackMessageKind.Speaking:
          isCallerSpeakingRef.current = report.isSpeaking;
          setState((current) =>
            current.status === SimulationCallStatus.Live
              ? { ...current, isCallerSpeaking: report.isSpeaking }
              : current,
          );
          if (!report.isSpeaking) finishEndedCall();
          return;
      }
    },
  );

  const ensureEngine = useEffectEvent(
    async (): Promise<SimulationAudioEngine | null> => {
      if (engineRef.current !== null) return engineRef.current;
      const engine = await openAudioEngine({
        purpose: input.purpose,
        primedContext: primedContextRef.current,
        onCaptured: handleCaptured,
        onPlaybackReport: handlePlaybackReport,
      });
      if (engine?.ownsContext) primedContextRef.current = null;
      engineRef.current = engine;
      return engine;
    },
  );

  // The external system is the relay socket and its redial timer, re-opened for
  // each dial loop.
  useEffect(() => {
    if (dialGeneration === null) return;

    let isCancelled = false;
    // Set once the call reaches a state no redial can change.
    let isSettled = false;
    let hasGoneLive = false;
    let failures = 0;
    let droppedAtMs: number | null = null;
    let socket: WebSocket | null = null;
    let redialTimer: number | null = null;
    let connectTimer: number | null = null;
    let drainTimer: number | null = null;

    function clearConnectTimer() {
      if (connectTimer !== null) window.clearTimeout(connectTimer);
      connectTimer = null;
    }

    function settle(next: SimulationCallState) {
      isSettled = true;
      isStreamingRef.current = false;
      clearConnectTimer();
      setState(next);
      socket?.close();
    }

    function fail(code: SimulationCallFailureCode, canRetry: boolean) {
      settle({ status: SimulationCallStatus.Failed, code, canRetry });
    }

    function failAsOver() {
      fail(SimulationCallFailureCode.ConnectionLost, false);
      releaseEngine();
      refreshAfterCallOver();
    }

    // Before the call first went live there is nothing to bring back, so a
    // failed connect is shown at once rather than retried behind a spinner.
    function redial() {
      if (isCancelled || isSettled) return;
      isStreamingRef.current = false;
      if (!hasGoneLive) {
        fail(SimulationCallFailureCode.ProviderUnavailable, true);
        return;
      }
      if (!canResumeCall()) {
        fail(SimulationCallFailureCode.ConnectionLost, true);
        return;
      }
      droppedAtMs ??= Date.now();
      if (
        Date.now() - droppedAtMs >=
        SIMULATION_CALL_CLIENT_RECONNECT_GRACE_MS
      ) {
        fail(SimulationCallFailureCode.ConnectionLost, true);
        return;
      }
      setState((current) =>
        current.status === SimulationCallStatus.Live
          ? {
              status: SimulationCallStatus.Reconnecting,
              connectedAt: current.connectedAt,
              captions: current.captions,
            }
          : current,
      );
      failures += 1;
      redialTimer = window.setTimeout(
        () => void dial(),
        toRedialDelayMs(failures),
      );
    }

    function handleFrame(
      frame: SimulationCallServerFrame,
      engine: SimulationAudioEngine,
    ) {
      switch (frame.kind) {
        case SimulationCallServerFrameKind.Ready:
          clearConnectTimer();
          failures = 0;
          droppedAtMs = null;
          hasGoneLive = true;
          isStreamingRef.current = true;
          // A relay that started a fresh session forgot the mute.
          if (isMutedRef.current) {
            sendFrame(socket, {
              kind: SimulationCallClientFrameKind.Mute,
              muted: true,
            });
          }
          setFailureMessage(null);
          setState((current) => ({
            status: SimulationCallStatus.Live,
            connectedAt: new Date(frame.startedAt),
            isMuted: isMutedRef.current,
            isCallerSpeaking: isCallerSpeakingRef.current,
            captions: captionsOf(current),
            microphone: engine.microphone,
          }));
          return;
        case SimulationCallServerFrameKind.PersonaTurnStarted:
          currentItemIdRef.current = frame.itemId;
          return;
        case SimulationCallServerFrameKind.Interrupted:
          postPlayback(engine, {
            kind: SimulationPlaybackMessageKind.Flush,
            itemId: frame.itemId,
          });
          return;
        case SimulationCallServerFrameKind.Caption:
          setState((current) =>
            withCaption(current, {
              id: frame.id,
              speaker: frame.speaker,
              text: frame.text,
              atMs: frame.atMs,
            }),
          );
          return;
        case SimulationCallServerFrameKind.Ended:
          settle({
            status: SimulationCallStatus.Ended,
            reason: frame.reason,
            durationSeconds: frame.durationSeconds,
          });
          isEndingRef.current = true;
          if (!isCallerSpeakingRef.current) {
            finishEndedCall();
            return;
          }
          drainTimer = window.setTimeout(
            finishEndedCall,
            SIMULATION_PLAYBACK_DRAIN_MAX_MS,
          );
          return;
        case SimulationCallServerFrameKind.Error:
          // A retryable error is followed by the relay closing, which redials.
          if (frame.retryable) return;
          if (frame.code === SimulationCallErrorCode.CallEnded) {
            failAsOver();
            return;
          }
          fail(SimulationCallFailureCode.ProviderUnavailable, true);
          return;
        case SimulationCallServerFrameKind.Superseded:
          settle({ status: SimulationCallStatus.Superseded });
          return;
        case SimulationCallServerFrameKind.Debug:
          setToolCalls((current) => [
            ...current,
            { toolCall: frame.toolCall, atMs: frame.atMs },
          ]);
          return;
        case SimulationCallServerFrameKind.PersonaTurnEnded:
        case SimulationCallServerFrameKind.State:
        case SimulationCallServerFrameKind.ProbeOk:
          return;
        default: {
          const unhandled: never = frame;
          throw new Error(`Unhandled call frame: ${JSON.stringify(unhandled)}`);
        }
      }
    }

    // Minted on every dial: the token only lives long enough to upgrade, and
    // the relay works out from the row whether this is a resume.
    async function dial(): Promise<void> {
      if (isCancelled || isSettled) return;

      let engine: SimulationAudioEngine | null;
      let access: ActionResult<SimulationCallAccess>;
      try {
        engine = await ensureEngine();
        if (isCancelled) return;
        if (engine === null) {
          fail(SimulationCallFailureCode.MicrophoneUnavailable, true);
          return;
        }
        access = await mintAccess();
      } catch {
        if (!isCancelled) redial();
        return;
      }
      if (isCancelled) return;
      if (!access.ok) {
        if (SIMULATION_CALL_OVER_ERROR_CODES.has(access.error.code)) {
          failAsOver();
          return;
        }
        setFailureMessage(access.error.message);
        redial();
        return;
      }

      const engineForSocket = engine;
      const opened = new WebSocket(toSimulationCallSocketUrl(access.data));
      opened.binaryType = "arraybuffer";
      socket = opened;
      socketRef.current = opened;
      connectTimer = window.setTimeout(
        () => opened.close(),
        SIMULATION_CONNECT_TIMEOUT_MS,
      );

      opened.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
        if (typeof event.data !== "string") {
          postPlayback(engineForSocket, {
            kind: SimulationPlaybackMessageKind.Audio,
            itemId: currentItemIdRef.current,
            pcm: event.data,
          });
          return;
        }
        const parsed = simulationCallServerFrameSchema.safeParse(
          parseFrame(event.data),
        );
        if (parsed.success) handleFrame(parsed.data, engineForSocket);
      };

      opened.onclose = (event) => {
        if (socketRef.current === opened) socketRef.current = null;
        if (isCancelled || isSettled) return;
        clearConnectTimer();
        if (event.code === SimulationCallCloseCode.Superseded) {
          settle({ status: SimulationCallStatus.Superseded });
          return;
        }
        if (
          event.code === SimulationCallCloseCode.Forbidden ||
          event.code === SimulationCallCloseCode.NotFound
        ) {
          failAsOver();
          return;
        }
        redial();
      };
    }

    void dial();

    return () => {
      isCancelled = true;
      isStreamingRef.current = false;
      clearConnectTimer();
      if (redialTimer !== null) window.clearTimeout(redialTimer);
      if (drainTimer !== null) window.clearTimeout(drainTimer);
      socketRef.current = null;
      socket?.close();
    };
  }, [dialGeneration]);

  // The external system is the audio graph, which outlives each dial loop and
  // goes only when the call's UI does.
  useEffect(
    () => () => {
      releaseEngine();
      void primedContextRef.current?.close();
      primedContextRef.current = null;
    },
    [],
  );

  // Runs inside the click: a browser only lets audio play from a context made
  // or resumed in one, and the recording's mix may have been suspended.
  function primeAudio() {
    if (input.purpose === SimulationConversationPurpose.Assessment) {
      void useAssessmentRecordingStore
        .getState()
        .callAudioMix?.context.resume();
    }
    if (engineRef.current !== null || typeof AudioContext === "undefined") {
      return;
    }
    primedContextRef.current ??= new AudioContext();
    void primedContextRef.current.resume();
  }

  function dialAgain() {
    primeAudio();
    setState({ status: SimulationCallStatus.Connecting });
    setDialGeneration((generation) => (generation ?? 0) + 1);
  }

  return {
    controller: {
      state,
      answer: () => {
        if (state.status === SimulationCallStatus.Idle) dialAgain();
      },
      hangUp: () => {
        if (state.status !== SimulationCallStatus.Live) return;
        sendFrame(socketRef.current, {
          kind: SimulationCallClientFrameKind.HangUp,
        });
      },
      toggleMute: () => {
        if (state.status !== SimulationCallStatus.Live) return;
        const isMuted = !state.isMuted;
        isMutedRef.current = isMuted;
        setState({ ...state, isMuted });
        sendFrame(socketRef.current, {
          kind: SimulationCallClientFrameKind.Mute,
          muted: isMuted,
        });
      },
      retry: () => {
        if (state.status === SimulationCallStatus.Failed && state.canRetry) {
          dialAgain();
        }
      },
      rejoin: () => {
        if (state.status === SimulationCallStatus.Superseded) dialAgain();
      },
      reportCaptions: (isOn) =>
        sendFrame(socketRef.current, {
          kind: SimulationCallClientFrameKind.CaptionsToggled,
          on: isOn,
        }),
    },
    toolCalls,
    failureMessage,
  };
}
