import { PreviewBindScope } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Anything that is not the loopback range is treated as reachable, including a
// link-local address: a forwarded port answers regardless, so the safe default
// for the Preview menu is a real link, not a disabled loopback hint.
/** Classify a decoded bind address as loopback-only or reachable on all interfaces. */
export function toPreviewBindScope(address: string): PreviewBindScope {
  if (address === "::1" || address.startsWith("127.")) {
    return PreviewBindScope.Loopback;
  }
  return PreviewBindScope.AllInterfaces;
}
