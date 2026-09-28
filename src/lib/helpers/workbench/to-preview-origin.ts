import { WORKBENCH_PREVIEW_PORT_PLACEHOLDER } from "@/lib/constants/workbench";
import type { ToPreviewOriginInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The proxy port is what E2B must forward for the dev server to see a localhost
// Host, so it role candidates; the raw port is only linked when no proxy was allocated.
/** Substitute the proxy port (or the raw port) into the provider's origin template. */
export function toPreviewOrigin({
  template,
  port,
  previewPort,
}: ToPreviewOriginInput): string {
  return template.replace(
    WORKBENCH_PREVIEW_PORT_PLACEHOLDER,
    String(previewPort ?? port),
  );
}
