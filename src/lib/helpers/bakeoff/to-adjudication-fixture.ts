import type { AdjudicationFixtureRecord } from "@/lib/schemas";
import type { AdjudicationFixture } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Rest-destructured rather than rebuilt field by field: this drops exactly the
// one named key and forwards anything added to the schema later, where an
// explicit object literal would silently drop it instead.
/**
 * Drop the incumbent's answer and narrow off the unjudged state, so grading can
 * neither read what production returned nor invent a verdict nobody authored.
 */
export function toAdjudicationFixture(
  record: AdjudicationFixtureRecord,
): AdjudicationFixture | null {
  const { producedVerdict: _producedVerdict, expectedVerdict, ...rest } = record;

  return expectedVerdict === null ? null : { ...rest, expectedVerdict };
}
