"use client";

import { useEffect } from "react";
import {
  SIMULATION_RING_INTERVAL_MS,
  SIMULATION_RING_TONE_MS,
  SIMULATION_RING_TONES_HZ,
} from "@/lib/constants/simulations";
import { playChime } from "@/lib/helpers/common/play-chime";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Pressing Start counts as the page's user gesture, so the context can resume
// here without a click of its own.
/** Rings like a phone, once straight away and then on an interval, while `isRinging` holds. */
export function useSimulationRing(isRinging: boolean): void {
  // The external system is the audio output.
  useEffect(() => {
    if (!isRinging || typeof AudioContext === "undefined") return;
    const audioContext = new AudioContext();
    const ring = () => {
      void audioContext.resume().catch(() => undefined);
      playChime({
        audioContext,
        tonesHz: SIMULATION_RING_TONES_HZ,
        toneMs: SIMULATION_RING_TONE_MS,
      });
    };
    ring();
    const intervalId = window.setInterval(ring, SIMULATION_RING_INTERVAL_MS);
    return () => {
      window.clearInterval(intervalId);
      void audioContext.close();
    };
  }, [isRinging]);
}
