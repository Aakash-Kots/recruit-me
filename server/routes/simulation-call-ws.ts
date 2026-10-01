import { Hono } from "hono";
import { upgradeWebSocket } from "hono/bun";
import type { WSContext } from "hono/ws";
import {
  SimulationCallCloseCode,
  SimulationCallServerFrameKind,
} from "@/lib/enums/simulations";
import {
  type SimulationCallClientFrame,
  type SimulationCallServerFrame,
  simulationCallClientFrameSchema,
} from "@/lib/schemas";
import { authenticateSimulationCallUpgrade } from "../lib/helpers/simulations/authenticate-simulation-call-upgrade";
import {
  attachSimulationCall,
  detachSimulationCall,
  receiveSimulationCallAudio,
  receiveSimulationCallFrame,
} from "../services/simulations/simulation-call-hub";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROBE_OK_FRAME: SimulationCallServerFrame = {
  kind: SimulationCallServerFrameKind.ProbeOk,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse and validate a JSON control frame, returning null on anything malformed. */
function parseClientFrame(data: string): SimulationCallClientFrame | null {
  try {
    const parsed = simulationCallClientFrameSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Read a binary message as bytes, whichever shape the runtime delivered it in. */
async function toAudioBytes(data: unknown): Promise<Uint8Array | null> {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  return null;
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Binary messages are microphone audio, text messages are JSON control frames. The
// Bun adapter wraps each event in a new WSContext, so the hub keys on the one from open.
/** The simulation call relay socket: one live voice call per conversation. */
export const simulationCallWsRoutes = new Hono().get(
  "/call",
  upgradeWebSocket(async (c) => {
    const auth = await authenticateSimulationCallUpgrade(
      c.req.query("token") ?? "",
    );
    const conversationId = auth.ok ? auth.claims.conversationId : null;
    let socket: WSContext | null = null;
    return {
      onOpen(_evt, ws) {
        if (!auth.ok) {
          ws.close(auth.code, "unauthorized");
          return;
        }
        if (conversationId === null) {
          ws.send(JSON.stringify(PROBE_OK_FRAME));
          ws.close(SimulationCallCloseCode.Normal, "probe ok");
          return;
        }
        socket = ws;
        attachSimulationCall({ conversationId, socket });
      },
      async onMessage(evt) {
        if (conversationId === null || socket === null) return;
        if (typeof evt.data === "string") {
          const frame = parseClientFrame(evt.data);
          if (frame === null) {
            console.warn("[simulation-call] dropped a malformed client frame");
            return;
          }
          receiveSimulationCallFrame({ conversationId, socket, frame });
          return;
        }
        const pcm = await toAudioBytes(evt.data);
        if (pcm !== null) {
          receiveSimulationCallAudio({ conversationId, socket, pcm });
        }
      },
      onClose() {
        if (conversationId !== null && socket !== null) {
          detachSimulationCall({ conversationId, socket });
        }
      },
    };
  }),
);
