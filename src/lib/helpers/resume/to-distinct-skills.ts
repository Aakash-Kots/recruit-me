import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type { NormalizedSkill } from "@/lib/types/resume";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NamedSkill = {
  name: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Collapse spellings that normalize alike, keeping the candidate's wording. */
export function toDistinctSkills(skills: NamedSkill[]): NormalizedSkill[] {
  const seen = new Map<string, string>();
  for (const skill of skills) {
    const normalizedName = normalizeSkillName(skill.name);
    if (normalizedName && !seen.has(normalizedName)) {
      seen.set(normalizedName, skill.name.trim());
    }
  }
  return [...seen].map(([normalizedName, name]) => ({ name, normalizedName }));
}
