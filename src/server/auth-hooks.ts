import { AuthProviderId } from "@/lib/enums/auth";
import { ImportedProfileClaimOutcome } from "@/lib/enums/candidate-profile";
import { claimImportedProfile } from "@/server/services/candidate-profile/claim-imported-profile";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { syncCandidateProfileIdentity } from "@/server/services/candidate-profile/sync-candidate-profile-identity";
import { requestGithubAccountIngestion } from "@/server/services/github/request-account-ingestion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatedUser = {
  id: string;
};

// `image` is optional rather than nullable: Better Auth types it as an optional
// nullable string, and a required field here fails contravariant checking.
type UpdatedUser = {
  id: string;
  name: string;
  image?: string | null;
};

// Typed by hand rather than importing Better Auth's Account: 1.4.x keeps adding
// fields, and these three are all the hooks read. accountId holds GitHub's
// numeric user id, which is what claiming keys on.
type WrittenAccount = {
  userId: string;
  providerId: string;
  accountId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Email/password signup writes an account row too, with providerId "credential".
// Without this filter every password signup would enqueue a GitHub ingestion
// that immediately fails as non-retriable.
async function claimThenRequestIngestion(
  writtenAccount: WrittenAccount | null | undefined,
): Promise<void> {
  if (writtenAccount?.providerId !== AuthProviderId.Github) return;

  try {
    // Before ingestion, so a person we already imported attaches to that
    // profile instead of ingesting into a second one alongside it.
    const claim = await claimImportedProfile({
      userId: writtenAccount.userId,
      githubUserDatabaseId: writtenAccount.accountId,
    });
    // Ingesting anyway would attach this identity to a second profile, which
    // the unique index refuses; leave the conflict for a human.
    if (
      claim.outcome === ImportedProfileClaimOutcome.OwnedByAnotherUser ||
      claim.outcome === ImportedProfileClaimOutcome.BlockedByExistingProfileData
    ) {
      console.warn(
        `[auth] Did not claim GitHub id ${writtenAccount.accountId} for user ${writtenAccount.userId}: ${claim.outcome}`,
      );
      return;
    }

    await requestGithubAccountIngestion({ userId: writtenAccount.userId });
  } catch (error) {
    console.error(
      `[auth] Failed to enqueue GitHub ingestion for user ${writtenAccount.userId}:`,
      error,
    );
  }
}

// /////////////////////////////////////////////
/* Hooks */
// /////////////////////////////////////////////

// Never throw in any of these: Better Auth commits the row first and does not
// catch, so a throw skips linkAccount and bricks the email. Reads repair the profile.
/** Better Auth database hooks: provision the profile, then start GitHub ingestion. */
export const authDatabaseHooks = {
  user: {
    create: {
      after: async (createdUser: CreatedUser) => {
        try {
          await ensureCandidateProfile({ userId: createdUser.id });
        } catch (error) {
          console.error(
            `[auth] Failed to provision candidate profile for user ${createdUser.id}:`,
            error,
          );
        }
      },
    },
    // The profile owns display identity for recruiter-facing reads, so its copy
    // has to follow the account's rather than being joined from it.
    update: {
      after: async (updatedUser: UpdatedUser | null | undefined) => {
        if (typeof updatedUser?.name !== "string") return;

        try {
          await syncCandidateProfileIdentity({
            target: { userId: updatedUser.id },
            displayName: updatedUser.name,
            avatarUrl: updatedUser.image ?? null,
          });
        } catch (error) {
          console.error(
            `[auth] Failed to sync profile identity for user ${updatedUser.id}:`,
            error,
          );
        }
      },
    },
  },
  account: {
    create: {
      after: async (createdAccount: WrittenAccount) => {
        await claimThenRequestIngestion(createdAccount);
      },
    },
    // Better Auth refreshes the linked account on every sign-in, so this is the
    // only resync path until a scheduled ingest cron exists. The day-keyed event
    // id is what stops repeated sign-ins from re-ingesting.
    update: {
      after: async (updatedAccount: WrittenAccount | null) => {
        await claimThenRequestIngestion(updatedAccount);
      },
    },
  },
};
