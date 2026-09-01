import { AuthProviderId } from "@/lib/enums/auth";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { requestGithubAccountIngestion } from "@/server/services/github/request-account-ingestion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatedUser = {
  id: string;
};

// Typed by hand rather than importing Better Auth's Account: 1.4.x keeps adding
// fields, and these three are all the hooks read.
type WrittenAccount = {
  userId: string;
  providerId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Email/password signup writes an account row too, with providerId "credential".
// Without this filter every password signup would enqueue a GitHub ingestion
// that immediately fails as non-retriable.
async function requestIngestionForGithubAccount(
  writtenAccount: WrittenAccount | null | undefined,
): Promise<void> {
  if (writtenAccount?.providerId !== AuthProviderId.Github) return;

  try {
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
  },
  account: {
    create: {
      after: async (createdAccount: WrittenAccount) => {
        await requestIngestionForGithubAccount(createdAccount);
      },
    },
    // Better Auth refreshes the linked account on every sign-in, so this is the
    // only resync path until a scheduled ingest cron exists. The day-keyed event
    // id is what stops repeated sign-ins from re-ingesting.
    update: {
      after: async (updatedAccount: WrittenAccount | null) => {
        await requestIngestionForGithubAccount(updatedAccount);
      },
    },
  },
};
