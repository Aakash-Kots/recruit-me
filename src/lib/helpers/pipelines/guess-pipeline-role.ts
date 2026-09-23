import { PIPELINE_ROLE_KEYWORDS } from "@/lib/constants/pipelines";
import { PipelineRole } from "@/lib/enums/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole words only, so "ai" does not fire inside "email" nor "pm" inside "npm".
// Keywords are plain letters, spaces and hyphens, so they need no escaping.
/** The role a pipeline name most likely hires for, or general when no keyword matches. */
export function guessPipelineRole(name: string): PipelineRole {
  const normalizedName = name.toLowerCase();
  const match = PIPELINE_ROLE_KEYWORDS.find(({ keywords }) =>
    keywords.some((keyword) =>
      new RegExp(`(?<![a-z0-9])${keyword}(?![a-z0-9])`).test(normalizedName),
    ),
  );
  return match?.role ?? PipelineRole.General;
}
