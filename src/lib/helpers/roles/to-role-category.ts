import { RoleCategory } from "@/lib/enums/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null is a row the category backfill has not reached yet, which renders like any
// role nobody has classified.
/** Read a stored role category back as the enum, defaulting to general. */
export function toRoleCategory(value: string | null): RoleCategory {
  return (
    Object.values(RoleCategory).find((entry) => entry === value) ??
    RoleCategory.General
  );
}
