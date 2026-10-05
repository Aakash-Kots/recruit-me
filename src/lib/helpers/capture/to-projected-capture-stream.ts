import { toCaptureCapability } from "@/lib/helpers/capture/to-capture-capability";
import { toCaptureSource } from "@/lib/helpers/capture/to-capture-source";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import type {
  ProjectedCaptureStream,
  StoredCaptureStream,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unknown source drops the whole stream, an unknown capability only itself,
// so a stream never claims to have seen something no reader understands.
/** Narrow a stored capture stream's enums, or nothing when its source is unrecognised. */
export function toProjectedCaptureStream(
  row: StoredCaptureStream,
): ProjectedCaptureStream | null {
  const source = toCaptureSource(row.source);
  if (source === null) return null;
  return {
    id: row.id,
    source,
    provider: row.provider === null ? null : toAgentProviderKind(row.provider),
    sourceKey: row.sourceKey,
    capabilities: row.capabilities.flatMap((capability) => {
      const known = toCaptureCapability(capability);
      return known === null ? [] : [known];
    }),
  };
}
