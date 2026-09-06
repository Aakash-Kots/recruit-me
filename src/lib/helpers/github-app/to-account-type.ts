import { GithubAccountType } from "@/lib/enums/github-app";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lowercased first because this reads two sources: our own column, which stores
// the enum's value, and GitHub's `target_type`, which is "User" or "Organization".
/** Read an account type back as the enum, treating anything unknown as a user. */
export function toGithubAccountType(value: string): GithubAccountType {
  const normalized = value.toLowerCase();
  return (
    Object.values(GithubAccountType).find((entry) => entry === normalized) ??
    GithubAccountType.User
  );
}
