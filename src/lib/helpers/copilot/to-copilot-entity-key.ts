import type { CopilotEntityRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** A string naming one workspace record, unique across kinds. */
export function toCopilotEntityKey(ref: CopilotEntityRef): string {
  return `${ref.kind}:${ref.id}`;
}
