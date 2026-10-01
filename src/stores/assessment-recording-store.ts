import { create } from "zustand";
import type { SimulationAudioOutput } from "@/lib/enums/simulations";
import type { CallAudioMix } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The captures a recording takes its segments from. */
type AssessmentRecordingStreams = {
  screenStream: MediaStream;
  /** Absent when the recording is screen only. */
  cameraStream: MediaStream | null;
  /** The raw microphone, set only when the screen's audio track is a mix it feeds. */
  microphoneStream: MediaStream | null;
  /** Set only when the screen's audio track is this mix's output. */
  callAudioMix: CallAudioMix | null;
};

type AssessmentRecordingStore = {
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  microphoneStream: MediaStream | null;
  callAudioMix: CallAudioMix | null;
  /** Plays the interruption chime; null until a click has unlocked it. */
  alertAudioContext: AudioContext | null;
  /** A simulation's headphones answer from the pre-flight; null until given. */
  audioOutput: SimulationAudioOutput | null;
  setStreams: (streams: AssessmentRecordingStreams) => void;
  setAudioOutput: (audioOutput: SimulationAudioOutput) => void;
  releaseStreams: () => void;
  primeAlertAudio: () => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Module state rather than component state: a capture permission is granted once,
// and a router refresh or a panel swap must not drop it and prompt again.
/** The screen, camera and microphone captures the assessment recorder is fed from. */
export const useAssessmentRecordingStore = create<AssessmentRecordingStore>(
  (set, get) => ({
    screenStream: null,
    cameraStream: null,
    microphoneStream: null,
    callAudioMix: null,
    alertAudioContext: null,
    audioOutput: null,
    setStreams: ({
      screenStream,
      cameraStream,
      microphoneStream,
      callAudioMix,
    }) => set({ screenStream, cameraStream, microphoneStream, callAudioMix }),
    setAudioOutput: (audioOutput) => set({ audioOutput }),
    releaseStreams: () => {
      const { screenStream, cameraStream, microphoneStream, callAudioMix } =
        get();
      [screenStream, cameraStream, microphoneStream].forEach((stream) =>
        stream?.getTracks().forEach((track) => track.stop()),
      );
      void callAudioMix?.context.close();
      set({
        screenStream: null,
        cameraStream: null,
        microphoneStream: null,
        callAudioMix: null,
      });
    },
    // Browsers only let a page play sound from a context created or resumed in a
    // click, so this runs inside one, long before a chime is needed.
    primeAlertAudio: () => {
      if (typeof AudioContext === "undefined") return;
      const alertAudioContext = get().alertAudioContext ?? new AudioContext();
      void alertAudioContext.resume();
      set({ alertAudioContext });
    },
  }),
);
