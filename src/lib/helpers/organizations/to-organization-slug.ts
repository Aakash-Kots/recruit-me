import { ORGANIZATION_SLUG_MAX_CHARACTERS } from "@/lib/constants/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// NFKD splits accented letters into base letter plus combining mark, so "Zürich"
// becomes "zurich" rather than losing the letter with the accent.
/** Derive the URL segment for a workspace from its display name. */
export function toOrganizationSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, ORGANIZATION_SLUG_MAX_CHARACTERS)
    .replace(/-+$/, "");
}
