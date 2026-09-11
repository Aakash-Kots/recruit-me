import { SessionEventSource } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored session event source back as the enum, or null if it has drifted. */
export function toSessionEventSource(value: string): SessionEventSource | null {
  return Object.values(SessionEventSource).find((entry) => entry === value) ?? null;
}
