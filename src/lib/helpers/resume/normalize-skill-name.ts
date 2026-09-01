import { SKILL_ALIASES } from "@/lib/constants/resume";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The alias map is consulted before punctuation is stripped, because stripping
// first would collapse C, C#, and C++ onto the same key.
/** Reduce a skill spelling to the key GitHub language names also normalize to. */
export function normalizeSkillName(name: string): string {
  const collapsed = name.trim().toLowerCase().replace(/\s+/g, " ");
  return SKILL_ALIASES[collapsed] ?? collapsed.replace(/[^a-z0-9]/g, "");
}
