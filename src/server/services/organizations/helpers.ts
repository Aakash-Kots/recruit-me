import { APIError } from "better-auth/api";
import { DatabaseError } from "pg";
import { OrganizationInvitationError } from "@/lib/errors/organizations";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import type { Organization } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToWorkspaceSummaryInput = {
  organization: Organization;
  role: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** SQLSTATE Postgres raises when an insert collides with a unique index. */
const PG_UNIQUE_VIOLATION_CODE = "23505";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Drizzle wraps the driver's error as the `cause` of its own, so the code has
// to be read through that wrapper rather than off the thrown value.
/** Whether an error is Postgres reporting a unique-index collision. */
export function isUniqueViolation(error: unknown): boolean {
  if (error instanceof DatabaseError) {
    return error.code === PG_UNIQUE_VIOLATION_CODE;
  }
  if (error instanceof Error && error.cause !== undefined) {
    return isUniqueViolation(error.cause);
  }
  return false;
}

// The plugin's APIError carries copy written for the caller, so it is kept;
// only the class changes, into one the action boundary knows how to map.
/** Run an organization-plugin invitation call, translating its refusals. */
export async function translateInvitationError<T>(
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof APIError) {
      throw new OrganizationInvitationError(error.message);
    }
    throw error;
  }
}

/** Flatten an organization row plus the viewer's role into the client shape. */
export function toWorkspaceSummary({
  organization,
  role,
}: ToWorkspaceSummaryInput): WorkspaceSummary {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    role: toOrganizationRole(role),
  };
}
