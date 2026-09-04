import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The `{ name }` wrapper the parse schema emitted before skills became bare names. */
type LegacyNamedSkill = {
  name: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a skills list that may still hold the wrapped shape. */
function toSkillNames(
  skills: readonly (string | LegacyNamedSkill)[] | undefined,
): string[] {
  if (!skills) return [];
  return skills.map((skill) => (typeof skill === "string" ? skill : skill.name));
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Fill in the sections a stored payload predates. `parsed_payload` is jsonb
 * behind a compile-time cast, so an older row's `projects` is undefined at
 * runtime while TypeScript insists it is an array a replayed persist can map.
 */
export function toCurrentParsedResume(parsed: ParsedResume): ParsedResume {
  return {
    summary: parsed.summary ?? null,
    experiences: parsed.experiences ?? [],
    skills: toSkillNames(parsed.skills),
    education: parsed.education ?? [],
    projects: parsed.projects ?? [],
    certifications: parsed.certifications ?? [],
    links: parsed.links ?? [],
  };
}
