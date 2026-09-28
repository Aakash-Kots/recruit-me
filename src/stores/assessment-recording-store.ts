import { create } from "zustand";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The captures a recording takes its segments from. */
type AssessmentRecordingStreams = {
  screenStream: MediaStream;
  /** Absent when the recording is screen only. */
  cameraStream: MediaStream | null;
};

type AssessmentRecordingStore = {
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  /** Plays the interruption chime; null until a click has unlocked it. */
  alertAudioContext: AudioContext | null;
  setStreams: (streams: AssessmentRecordingStreams) => void;
  releaseStreams: () => void;
  primeAlertAudio: () => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Module state rather than component state: a capture permission is granted once,
// and a router refresh or a panel swap must not drop it and prompt again.
/** The screen and camera captures the assessment recorder is fed from. */
export const useAssessmentRecordingStore = create<AssessmentRecordingStore>(
  (set, get) => ({
    screenStream: null,
    cameraStream: null,
    alertAudioContext: null,
    setStreams: ({ screenStream, cameraStream }) =>
      set({ screenStream, cameraStream }),
    releaseStreams: () => {
      const { screenStream, cameraStream } = get();
      [screenStream, cameraStream].forEach((stream) =>
        stream?.getTracks().forEach((track) => track.stop()),
      );
      set({ screenStream: null, cameraStream: null });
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
