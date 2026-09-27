import type { BriefSectionBlock } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An edited block may have lost the line ending that kept the next heading on
// its own line; one is restored only then, so an untouched body joins back exactly.
/** Join brief sections back into one Markdown body. */
export function joinBriefSections(blocks: readonly BriefSectionBlock[]): string {
  return blocks
    .map((block, index) => {
      const content = block.leading + block.text + block.trailing;
      const isLast = index === blocks.length - 1;
      const headingLine =
        block.headingLine === null ||
        block.headingLine.endsWith("\n") ||
        content === ""
          ? (block.headingLine ?? "")
          : `${block.headingLine}\n`;
      const separatedContent =
        !isLast && content !== "" && !content.endsWith("\n")
          ? `${content}\n\n`
          : content;
      return headingLine + separatedContent;
    })
    .join("");
}
