import type { BuildBriefReadmeInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Text only: the candidate projection carries no priority, so none can leak here.
/** A blank repository's README: the brief, then "What we'll check" when criteria are pinned. */
export function buildBriefReadme({
  briefTitle,
  briefBody,
  successCriteria,
}: BuildBriefReadmeInput): string {
  const brief = `# ${briefTitle}\n\n${briefBody}\n`;
  if (successCriteria.length === 0) return brief;
  const bullets = successCriteria
    .map((criterion) => `- ${criterion.text}`)
    .join("\n");
  return `${brief}\n## What we'll check\n\n${bullets}\n`;
}
