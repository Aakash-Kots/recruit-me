import type { IsAcceptedDisplaySurfaceInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lenient on purpose: a browser that does not report the surface cannot be told
// apart from one that shared an accepted one, so only a reported other surface fails.
/** Whether a screen share's reported `displaySurface` is one the recording accepts. */
export function isAcceptedDisplaySurface({
  surface,
  accepted,
}: IsAcceptedDisplaySurfaceInput): boolean {
  return surface === undefined || accepted.some((candidate) => candidate === surface);
}
