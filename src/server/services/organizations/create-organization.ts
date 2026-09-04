import { like, or, eq } from "drizzle-orm";
import { ORGANIZATION_RESERVED_SLUGS } from "@/lib/constants/organizations";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  OrganizationProvisioningError,
  OrganizationSlugTakenError,
} from "@/lib/errors/organizations";
import { resolveUniqueOrganizationSlug } from "@/lib/helpers/organizations/resolve-unique-organization-slug";
import { toOrganizationSlug } from "@/lib/helpers/organizations/to-organization-slug";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member, organization } from "@/server/db/schema";
import type { Organization } from "@/server/db/types";
import { isUniqueViolation } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateOrganizationInput = {
  name: string;
  ownerUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Create a workspace with a unique slug and make the caller its owner. */
export async function createOrganization({
  name,
  ownerUserId,
  database = db,
}: CreateOrganizationInput): Promise<Organization> {
  const baseSlug = toOrganizationSlug(name);

  try {
    return await database.transaction(async (transaction) => {
      // Read then insert rather than insert-and-retry: the unique index still
      // catches the race, which the catch below turns into a typed error.
      const taken = await transaction
        .select({ slug: organization.slug })
        .from(organization)
        .where(
          or(
            eq(organization.slug, baseSlug),
            like(organization.slug, `${baseSlug}-%`),
          ),
        );

      const slug = resolveUniqueOrganizationSlug({
        base: baseSlug,
        takenSlugs: [
          ...ORGANIZATION_RESERVED_SLUGS,
          ...taken.map((row) => row.slug),
        ],
      });

      const [created] = await transaction
        .insert(organization)
        .values({ name, slug })
        .returning();
      if (!created) throw new OrganizationProvisioningError();

      await transaction.insert(member).values({
        organizationId: created.id,
        userId: ownerUserId,
        role: OrganizationRole.Owner,
      });

      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new OrganizationSlugTakenError();
    throw error;
  }
}
