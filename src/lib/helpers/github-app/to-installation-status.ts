import {
  GithubInstallationAction,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// new_permissions_accepted lands on active because the row's permission map is
// rewritten from the payload alongside it; the status itself does not move.
/** The status an `installation` webhook action moves the row to, or null to ignore it. */
export function toInstallationStatus(
  action: string | null,
): GithubInstallationStatus | null {
  switch (action) {
    case GithubInstallationAction.Created:
    case GithubInstallationAction.Unsuspend:
    case GithubInstallationAction.NewPermissionsAccepted:
      return GithubInstallationStatus.Active;
    case GithubInstallationAction.Suspend:
      return GithubInstallationStatus.Suspended;
    case GithubInstallationAction.Deleted:
      return GithubInstallationStatus.Removed;
    default:
      return null;
  }
}
