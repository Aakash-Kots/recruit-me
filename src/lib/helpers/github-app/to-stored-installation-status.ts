import { GithubInstallationStatus } from "@/lib/enums/github-app";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored installation status back as the enum, defaulting to removed. */
export function toStoredInstallationStatus(
  value: string,
): GithubInstallationStatus {
  return (
    Object.values(GithubInstallationStatus).find((entry) => entry === value) ??
    GithubInstallationStatus.Removed
  );
}
