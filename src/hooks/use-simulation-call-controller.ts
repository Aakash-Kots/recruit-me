"use client";

import { createContext, useContext } from "react";
import type { SimulationCallController } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Null until the call runtime provides one, which leaves the call panel in its
// pre-call state with no Answer; the dev demo provides a scripted controller.
/** The controller that drives the simulation call on this page. */
export const SimulationCallControllerContext =
  createContext<SimulationCallController | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** The simulation call's controller, or null where no call runtime is connected. */
export function useSimulationCallController(): SimulationCallController | null {
  return useContext(SimulationCallControllerContext);
}
