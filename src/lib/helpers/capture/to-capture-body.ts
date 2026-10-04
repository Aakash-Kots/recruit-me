import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { CaptureBody } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Postgres text rejects NUL and a lone surrogate would hash apart from the
// bytes the driver sends, so both are replaced before the hash is taken.
/** Make a text storable as a capture body and key it by the sha256 of what is stored. */
export async function toCaptureBody(text: string): Promise<CaptureBody> {
  const content = text.replaceAll("\u0000", "�").toWellFormed();
  return { sha256: await toSha256Hex(content), content };
}
