"use client";

import { createContext, useContext } from "react";
import type { TrackWorkbenchEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Null rather than a no-op default: a pane that tracks outside the provider is a
// wiring mistake, and a silent drop would only surface as missing rows later.
/** The workbench telemetry queue's `track`, published by `WorkbenchTelemetryProvider`. */
export const WorkbenchTelemetryContext =
  createContext<TrackWorkbenchEvent | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Track one workbench session event from inside the telemetry provider. */
export function useTelemetry(): TrackWorkbenchEvent {
  const track = useContext(WorkbenchTelemetryContext);
  if (track === null) {
    throw new Error("useTelemetry must be used inside WorkbenchTelemetryProvider");
  }

  return track;
}
