import type { BriefSection } from "@/lib/enums/assessments";
import { findBriefSectionDefinition } from "@/lib/helpers/assessments/find-brief-section-definition";
import type { BriefSectionBlock } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HeadingScan = {
  fenceMarker: string | null;
  headingIndexes: readonly number[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_PATTERN = /[^\n]*\n|[^\n]+$/g;
const HEADING_PATTERN = /^##[ \t]+(.*\S)[ \t]*$/;
const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/;
const LINE_ENDING_PATTERN = /\r?\n$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A `## ` line inside a fenced code block is code, not a section boundary.
/** The indexes of the lines that open a `##` section. */
function findHeadingIndexes(lines: readonly string[]): readonly number[] {
  const scan = lines.reduce<HeadingScan>(
    (state, line, index) => {
      const stripped = line.replace(LINE_ENDING_PATTERN, "");
      const fence = FENCE_PATTERN.exec(stripped)?.[1];
      if (fence !== undefined) {
        if (state.fenceMarker === null) return { ...state, fenceMarker: fence };
        if (fence.startsWith(state.fenceMarker)) {
          return { ...state, fenceMarker: null };
        }
        return state;
      }
      if (state.fenceMarker !== null || !HEADING_PATTERN.test(stripped)) {
        return state;
      }
      return { ...state, headingIndexes: [...state.headingIndexes, index] };
    },
    { fenceMarker: null, headingIndexes: [] },
  );
  return scan.headingIndexes;
}

/** Split raw section content into its surrounding whitespace and its text. */
function toBlockContent(
  content: string,
): Pick<BriefSectionBlock, "leading" | "text" | "trailing"> {
  const leading = /^\s*/.exec(content)?.[0] ?? "";
  if (leading.length === content.length) {
    return { leading: content, text: "", trailing: "" };
  }
  const trailing = /\s*$/.exec(content)?.[0] ?? "";
  return {
    leading,
    text: content.slice(leading.length, content.length - trailing.length),
    trailing,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lossless: joining the blocks back gives the exact body, for any string. The
// first block is always the text before the first heading, even when empty.
/** Split a brief body into its `##` sections, matching the canonical ones. */
export function splitBriefSections(body: string): BriefSectionBlock[] {
  const lines = body.match(LINE_PATTERN) ?? [];
  const headingIndexes = findHeadingIndexes(lines);
  const intro: BriefSectionBlock = {
    headingLine: null,
    heading: null,
    section: null,
    ...toBlockContent(lines.slice(0, headingIndexes[0] ?? lines.length).join("")),
  };

  const sections = headingIndexes.map((lineIndex, position) => {
    const headingLine = lines[lineIndex] ?? "";
    const heading =
      HEADING_PATTERN.exec(headingLine.replace(LINE_ENDING_PATTERN, ""))?.[1] ??
      "";
    const content = lines
      .slice(lineIndex + 1, headingIndexes[position + 1] ?? lines.length)
      .join("");
    return { headingLine, heading, content };
  });

  // Only a canonical heading's first appearance is that section; a repeat is
  // kept as a custom section so no text is ever folded into another block.
  const blocks = sections.reduce<BriefSectionBlock[]>((built, parsed) => {
    const definition = findBriefSectionDefinition(parsed.heading);
    const section: BriefSection | null =
      definition !== undefined &&
      !built.some((block) => block.section === definition.section)
        ? definition.section
        : null;
    return [
      ...built,
      {
        headingLine: parsed.headingLine,
        heading: parsed.heading,
        section,
        ...toBlockContent(parsed.content),
      },
    ];
  }, []);

  return [intro, ...blocks];
}
