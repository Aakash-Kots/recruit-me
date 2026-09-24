import { RoleStageKind } from "@/lib/enums/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored stage kind back as the enum, treating anything unknown as custom. */
export function toRoleStageKind(value: string): RoleStageKind {
  return (
    Object.values(RoleStageKind).find((entry) => entry === value) ??
    RoleStageKind.Custom
  );
}
