import type { ServerWebSocket } from "bun";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What every upgraded socket carries, decided before the connection is registered. */
export type WorkbenchSocketData = {
  // Set when the upgrade was rejected: the socket is upgraded anyway and closed
  // from `open`, because a rejected upgrade reaches the browser without a code.
  closeCode: number | null;
  closeReason: string;
  /** Channel key to the last `seq` this connection has been sent. */
  attachments: Map<string, number>;
  lastPongAt: number;
};

/** One browser connection to this daemon. */
export type WorkbenchSocket = ServerWebSocket<WorkbenchSocketData>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The data an accepted upgrade starts with. */
export function toAcceptedSocketData(): WorkbenchSocketData {
  return {
    closeCode: null,
    closeReason: "",
    attachments: new Map(),
    lastPongAt: Date.now(),
  };
}

/** The data a rejected upgrade carries so `open` can close with a real code. */
export function toRejectedSocketData(
  closeCode: number,
  closeReason: string,
): WorkbenchSocketData {
  return {
    closeCode,
    closeReason,
    attachments: new Map(),
    lastPongAt: Date.now(),
  };
}
