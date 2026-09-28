import { ASSESSMENT_BRIEF_SECTIONS } from "@/lib/constants/assessments";
import type { BriefSectionDefinition } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Lower-cased, curly apostrophes straightened, runs of spaces collapsed. */
function normalizeHeading(heading: string): string {
  return heading.toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ").trim();
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The canonical brief section a `##` heading names, matched loosely, if any. */
export function findBriefSectionDefinition(
  heading: string,
): BriefSectionDefinition | undefined {
  const normalized = normalizeHeading(heading);
  return ASSESSMENT_BRIEF_SECTIONS.find(
    (definition) => normalizeHeading(definition.heading) === normalized,
  );
}
