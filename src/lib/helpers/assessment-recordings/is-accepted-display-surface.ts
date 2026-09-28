import { DisplaySurface } from "@/lib/enums/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lenient on purpose: a browser that does not report the surface cannot be told
// apart from one that shared the whole screen, so only a reported window or tab fails.
/** Whether a screen share's reported `displaySurface` counts as the entire screen. */
export function isAcceptedDisplaySurface(surface: string | undefined): boolean {
  return surface === undefined || surface === DisplaySurface.Monitor;
}
