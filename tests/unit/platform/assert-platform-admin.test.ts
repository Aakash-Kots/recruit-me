import { beforeEach, describe, expect, test, vi } from "vitest";
import { PlatformRole } from "@/lib/enums/platform";
import { PlatformAdminRequiredError } from "@/lib/errors/platform";
import { assertPlatformAdmin } from "@/server/services/platform/assert-platform-admin";
import { findPlatformRole } from "@/server/services/platform/find-platform-role";

// Mocked rather than reaching the database: the branch under test is the role
// comparison, and the lookup it wraps is a single indexed read.
vi.mock("@/server/services/platform/find-platform-role", () => ({
  findPlatformRole: vi.fn(),
}));

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assertPlatformAdmin", () => {
  beforeEach(() => {
    vi.mocked(findPlatformRole).mockReset();
  });

  test("passes for an admin", async () => {
    vi.mocked(findPlatformRole).mockResolvedValue(PlatformRole.Admin);

    await expect(
      assertPlatformAdmin({ userId: "user_1" }),
    ).resolves.toBeUndefined();
  });

  test("throws for a member", async () => {
    vi.mocked(findPlatformRole).mockResolvedValue(PlatformRole.Member);

    await expect(assertPlatformAdmin({ userId: "user_1" })).rejects.toThrow(
      PlatformAdminRequiredError,
    );
  });

  // Fails closed rather than treating an absent user as unrestricted.
  test("throws when no such user exists", async () => {
    vi.mocked(findPlatformRole).mockResolvedValue(null);

    await expect(assertPlatformAdmin({ userId: "ghost" })).rejects.toThrow(
      PlatformAdminRequiredError,
    );
  });
});
