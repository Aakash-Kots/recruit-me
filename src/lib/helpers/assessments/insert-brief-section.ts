import { ASSESSMENT_BRIEF_SECTIONS } from "@/lib/constants/assessments";
import type {
  BriefSectionBlock,
  InsertBriefSectionInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Placed before the first canonical section that comes after it, so a body
// filled in any order still reads build, scope, submit, judged.
/** Add an empty canonical section where it belongs among the body's blocks. */
export function insertBriefSection({
  blocks,
  section,
}: InsertBriefSectionInput): BriefSectionBlock[] {
  const order = ASSESSMENT_BRIEF_SECTIONS.findIndex(
    (definition) => definition.section === section,
  );
  const definition = ASSESSMENT_BRIEF_SECTIONS[order];
  if (definition === undefined) return [...blocks];

  const nextIndex = blocks.findIndex(
    (block) =>
      block.section !== null &&
      ASSESSMENT_BRIEF_SECTIONS.findIndex(
        (candidate) => candidate.section === block.section,
      ) > order,
  );
  const insertAt = nextIndex === -1 ? blocks.length : nextIndex;
  const inserted: BriefSectionBlock = {
    headingLine: `## ${definition.heading}\n`,
    heading: definition.heading,
    section,
    leading: "\n",
    text: "",
    trailing: "",
  };

  // The block before gets a blank line under its text, so the new heading does
  // not sit flush against the paragraph above it.
  const spaced = blocks.map((block, index) =>
    index === insertAt - 1 && block.text !== "" && !block.trailing.includes("\n\n")
      ? { ...block, trailing: "\n\n" }
      : block,
  );
  return [...spaced.slice(0, insertAt), inserted, ...spaced.slice(insertAt)];
}
