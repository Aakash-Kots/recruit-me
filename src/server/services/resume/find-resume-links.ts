import { asc, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeLink } from "@/server/db/schema";
import type { ResumeLink } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeLinksInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a resume's external links in the order the document listed them. */
export async function findResumeLinks(
  input: FindResumeLinksInput,
): Promise<ResumeLink[]> {
  const database = input.database ?? db;

  return database
    .select()
    .from(resumeLink)
    .where(eq(resumeLink.resumeId, input.resumeId))
    .orderBy(asc(resumeLink.displayOrder));
}
