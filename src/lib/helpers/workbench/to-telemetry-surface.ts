import { TelemetrySurface } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A DOM attribute is a plain string, which TypeScript will not assign to a
// string enum however identical the values are.
/** Read a `data-telemetry-surface` attribute back as the enum, or null when absent. */
export function toTelemetrySurface(
  value: string | null | undefined,
): TelemetrySurface | null {
  return Object.values(TelemetrySurface).find((entry) => entry === value) ?? null;
}
