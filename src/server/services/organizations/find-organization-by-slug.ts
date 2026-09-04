import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organization } from "@/server/db/schema";
import type { Organization } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindOrganizationBySlugInput = {
  slug: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Look a workspace up by the slug in its URL. */
export async function findOrganizationBySlug({
  slug,
  database = db,
}: FindOrganizationBySlugInput): Promise<Organization | null> {
  const [row] = await database
    .select()
    .from(organization)
    .where(eq(organization.slug, slug))
    .limit(1);
  return row ?? null;
}
