"use client";

import { createContext, useContext } from "react";
import type { SimulationCallController } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Undefined means nothing above provided one, so the simulation workspace runs
// the real call; the dev demo provides a scripted controller, or null to show
// the panel with no call runtime at all.
/** The controller that drives the simulation call on this page. */
export const SimulationCallControllerContext = createContext<
  SimulationCallController | null | undefined
>(undefined);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** The simulation call's controller, or null where no call runtime is connected. */
export function useSimulationCallController(): SimulationCallController | null {
  return useContext(SimulationCallControllerContext) ?? null;
}
