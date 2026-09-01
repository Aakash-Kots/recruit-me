import type { InferSelectModel } from "drizzle-orm";
import type {
  candidateProfile,
  githubAccount,
  githubRepository,
  user,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////
// Row types inferred from the schema. Import these instead of re-deriving.

export type User = InferSelectModel<typeof user>;

export type CandidateProfile = InferSelectModel<typeof candidateProfile>;

export type GithubAccount = InferSelectModel<typeof githubAccount>;

export type GithubRepository = InferSelectModel<typeof githubRepository>;
