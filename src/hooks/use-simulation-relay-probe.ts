"use client";

import { useEffect, useState } from "react";
import { checkSimulationPreflight } from "@/app/dashboard/actions";
import { SIMULATION_CONNECT_TIMEOUT_MS } from "@/lib/constants/simulations";
import {
  SimulationCallServerFrameKind,
  SimulationRelayProbeStatus,
} from "@/lib/enums/simulations";
import { toSimulationCallSocketUrl } from "@/lib/helpers/simulations/to-simulation-call-socket-url";
import { simulationCallServerFrameSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseSimulationRelayProbeInput = {
  /** Null skips the probe, as a resumed take does. */
  assessmentId: string | null;
};

type SimulationRelayProbe = {
  status: SimulationRelayProbeStatus;
  checkAgain: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// A corporate proxy that strips WebSocket upgrades passes every other check, so
// the only honest test is to open the same socket the call will.
/** Open a throwaway socket to the call relay and report whether it answered. */
export function useSimulationRelayProbe({
  assessmentId,
}: UseSimulationRelayProbeInput): SimulationRelayProbe {
  const [status, setStatus] = useState(SimulationRelayProbeStatus.Checking);
  const [generation, setGeneration] = useState(0);

  // The external system is the call relay, reached over a one-shot socket.
  useEffect(() => {
    if (assessmentId === null) return;
    let isCancelled = false;
    let socket: WebSocket | null = null;
    const timeoutId = window.setTimeout(() => {
      if (!isCancelled) setStatus(SimulationRelayProbeStatus.Blocked);
      socket?.close();
    }, SIMULATION_CONNECT_TIMEOUT_MS);

    const settle = (settled: SimulationRelayProbeStatus) => {
      window.clearTimeout(timeoutId);
      if (!isCancelled) setStatus(settled);
    };

    void checkSimulationPreflight({ assessmentId }).then((access) => {
      if (isCancelled) return;
      if (!access.ok) {
        settle(SimulationRelayProbeStatus.Blocked);
        return;
      }
      const opened = new WebSocket(toSimulationCallSocketUrl(access.data));
      socket = opened;
      opened.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data !== "string") return;
        const frame = simulationCallServerFrameSchema.safeParse(
          JSON.parse(event.data),
        );
        if (
          frame.success &&
          frame.data.kind === SimulationCallServerFrameKind.ProbeOk
        ) {
          settle(SimulationRelayProbeStatus.Reachable);
          opened.close();
        }
      };
      opened.onerror = () => settle(SimulationRelayProbeStatus.Blocked);
    });

    return () => {
      isCancelled = true;
      window.clearTimeout(timeoutId);
      socket?.close();
    };
  }, [assessmentId, generation]);

  return {
    status,
    checkAgain: () => {
      setStatus(SimulationRelayProbeStatus.Checking);
      setGeneration((current) => current + 1);
    },
  };
}
