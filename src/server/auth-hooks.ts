import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatedUser = {
  id: string;
};

// /////////////////////////////////////////////
/* Hooks */
// /////////////////////////////////////////////

// Never throw here: Better Auth commits the user row first and does not catch,
// so a throw skips linkAccount and bricks the email. Reads repair the profile.
/** Better Auth database hooks: provision the 1:1 candidate profile at signup. */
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
};
