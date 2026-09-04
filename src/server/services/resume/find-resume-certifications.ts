import { asc, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeCertification } from "@/server/db/schema";
import type { ResumeCertification } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeCertificationsInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a resume's certifications in the order the document listed them. */
export async function findResumeCertifications(
  input: FindResumeCertificationsInput,
): Promise<ResumeCertification[]> {
  const database = input.database ?? db;

  return database
    .select()
    .from(resumeCertification)
    .where(eq(resumeCertification.resumeId, input.resumeId))
    .orderBy(asc(resumeCertification.displayOrder));
}
