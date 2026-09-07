import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { ImportedProfileProvisioningError } from "@/lib/errors/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateImportedCandidateProfileInput = {
  displayName: string;
  avatarUrl: string | null;
  isSearchable: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Takes a transaction so the caller can commit this alongside the row that
// references it; nothing else can find an imported profile nobody points at.
/** Insert a profile for a person who has never signed up. */
export async function createImportedCandidateProfile({
  displayName,
  avatarUrl,
  isSearchable,
  database = db,
}: CreateImportedCandidateProfileInput): Promise<string> {
  const [created] = await database
    .insert(candidateProfile)
    .values({
      userId: null,
      origin: CandidateProfileOrigin.Imported,
      displayName,
      avatarUrl,
      isSearchable,
    })
    .returning({ id: candidateProfile.id });

  if (!created) throw new ImportedProfileProvisioningError();
  return created.id;
}
