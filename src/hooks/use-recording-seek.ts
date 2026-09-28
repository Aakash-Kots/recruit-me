"use client";

import { createContext, useContext } from "react";
import type { RecordingSeek } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The recording player's seek, published to whatever it renders below its controls. */
export const RecordingSeekContext = createContext<RecordingSeek | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Move the enclosing recording player's playhead from content rendered inside it. */
export function useRecordingSeek(): RecordingSeek {
  const seekTo = useContext(RecordingSeekContext);
  if (seekTo === null) {
    throw new Error("useRecordingSeek must be used inside RecordingPlayer");
  }

  return seekTo;
}
