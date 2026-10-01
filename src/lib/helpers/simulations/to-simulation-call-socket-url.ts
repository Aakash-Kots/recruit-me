import type { SimulationCallAccess } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Append the minted token to the call relay's socket URL. */
export function toSimulationCallSocketUrl(
  access: SimulationCallAccess,
): string {
  const url = new URL(access.wsUrl);
  url.searchParams.set("token", access.token);
  return url.toString();
}
