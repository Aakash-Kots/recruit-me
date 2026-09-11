import type { WorkbenchChannelRef } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The wire discriminator has to be a literal, so this composite lives only in
// the maps that key ring buffers and store slices, never on a frame.
/** The map key naming one multiplexed stream, e.g. `control` or `terminal:<id>`. */
export function toWorkbenchChannelKey({
  channel,
  channelId,
}: WorkbenchChannelRef): string {
  return channelId === null ? channel : `${channel}:${channelId}`;
}
