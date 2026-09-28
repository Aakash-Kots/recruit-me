"use client";

import { useEffect, useState } from "react";
import { computeAudioLevel } from "@/lib/helpers/assessment-recordings/compute-audio-level";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANALYSER_FFT_SIZE = 1024;

// Twenty steps are finer than a meter bar can show, and a steady level re-renders nothing.
const LEVEL_STEPS = 20;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external systems are Web Audio and the animation frame loop; the context
// is closed on cleanup because browsers cap how many can be open at once.
/** A live 0-to-1 loudness reading of a stream's audio, 0 while there is none. */
export function useAudioLevel(stream: MediaStream | null): number {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (stream === null || stream.getAudioTracks().length === 0) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    context.createMediaStreamSource(stream).connect(analyser);
    // Safari opens a context suspended when it is not created inside a click.
    void context.resume();

    const samples = new Float32Array(analyser.fftSize);
    let frameId = 0;
    const readLevel = () => {
      analyser.getFloatTimeDomainData(samples);
      setLevel(Math.round(computeAudioLevel(samples) * LEVEL_STEPS) / LEVEL_STEPS);
      frameId = window.requestAnimationFrame(readLevel);
    };
    frameId = window.requestAnimationFrame(readLevel);

    return () => {
      window.cancelAnimationFrame(frameId);
      setLevel(0);
      void context.close();
    };
  }, [stream]);

  return level;
}
