import { ORGANIZATION_SLUG_MAX_CHARACTERS } from "@/lib/constants/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveUniqueOrganizationSlugInput = {
  base: string;
  /** Every slug already in use that shares the base, plus any reserved words. */
  takenSlugs: readonly string[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Numbered from 2 rather than 1: "acme" and "acme-2" read as first and second,
// while "acme-1" beside "acme" reads as a mistake.
/** Pick the first free slug: the base itself, else the base with a counter. */
export function resolveUniqueOrganizationSlug({
  base,
  takenSlugs,
}: ResolveUniqueOrganizationSlugInput): string {
  const taken = new Set(takenSlugs);
  if (!taken.has(base)) return base;

  for (let counter = 2; ; counter += 1) {
    const suffix = `-${counter}`;
    const candidate = `${base.slice(0, ORGANIZATION_SLUG_MAX_CHARACTERS - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}
