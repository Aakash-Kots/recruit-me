"use client";

import { createContext, useContext } from "react";
import type { EvalRerunState } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The answer board's eval re-run state, published by `EvalRerunProvider`. */
export const EvalRerunContext = createContext<EvalRerunState | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Read or request eval re-runs from inside the answer board's re-run provider. */
export function useEvalRerun(): EvalRerunState {
  const state = useContext(EvalRerunContext);
  if (state === null) {
    throw new Error("useEvalRerun must be used inside EvalRerunProvider");
  }

  return state;
}
