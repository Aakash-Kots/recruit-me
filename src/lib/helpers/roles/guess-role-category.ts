import { ROLE_CATEGORY_KEYWORDS } from "@/lib/constants/roles";
import { RoleCategory } from "@/lib/enums/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole words only, so "ai" does not fire inside "email" nor "pm" inside "npm".
// Keywords are plain letters, spaces and hyphens, so they need no escaping.
/** The category a role name most likely belongs to, or general when no keyword matches. */
export function guessRoleCategory(name: string): RoleCategory {
  const normalizedName = name.toLowerCase();
  const match = ROLE_CATEGORY_KEYWORDS.find(({ keywords }) =>
    keywords.some((keyword) =>
      new RegExp(`(?<![a-z0-9])${keyword}(?![a-z0-9])`).test(normalizedName),
    ),
  );
  return match?.category ?? RoleCategory.General;
}
