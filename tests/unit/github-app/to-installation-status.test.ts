import { describe, expect, test } from "vitest";
import {
  GithubInstallationAction,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";
import { toInstallationStatus } from "@/lib/helpers/github-app/to-installation-status";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toInstallationStatus", () => {
  test("created and unsuspend both mean the installation is live", () => {
    expect(toInstallationStatus(GithubInstallationAction.Created)).toBe(
      GithubInstallationStatus.Active,
    );
    expect(toInstallationStatus(GithubInstallationAction.Unsuspend)).toBe(
      GithubInstallationStatus.Active,
    );
  });

  // The permission map is rewritten alongside it; the status itself does not move.
  test("accepting new permissions leaves the installation active", () => {
    expect(
      toInstallationStatus(GithubInstallationAction.NewPermissionsAccepted),
    ).toBe(GithubInstallationStatus.Active);
  });

  test("suspend and deleted are distinct end states", () => {
    expect(toInstallationStatus(GithubInstallationAction.Suspend)).toBe(
      GithubInstallationStatus.Suspended,
    );
    expect(toInstallationStatus(GithubInstallationAction.Deleted)).toBe(
      GithubInstallationStatus.Removed,
    );
  });

  test("an action GitHub adds later is ignored rather than guessed at", () => {
    expect(toInstallationStatus("transferred")).toBeNull();
    expect(toInstallationStatus(null)).toBeNull();
  });
});
