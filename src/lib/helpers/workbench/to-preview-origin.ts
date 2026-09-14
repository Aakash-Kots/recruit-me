import { WORKBENCH_PREVIEW_PORT_PLACEHOLDER } from "@/lib/constants/workbench";
import type { ToPreviewOriginInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Substitute a port into the provider's origin template to reach one forwarded port. */
export function toPreviewOrigin({ template, port }: ToPreviewOriginInput): string {
  return template.replace(WORKBENCH_PREVIEW_PORT_PLACEHOLDER, String(port));
}
