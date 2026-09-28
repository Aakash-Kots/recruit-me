import { ASSESSMENT_RECORDING_MIC_LEVEL_GAIN } from "@/lib/constants/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A mic meter reading from 0 to 1, from one window of time-domain samples between -1 and 1. */
export function computeAudioLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  const sumOfSquares = Array.from(samples).reduce(
    (sum, sample) => sum + sample * sample,
    0,
  );
  const rootMeanSquare = Math.sqrt(sumOfSquares / samples.length);
  return Math.min(1, rootMeanSquare * ASSESSMENT_RECORDING_MIC_LEVEL_GAIN);
}
