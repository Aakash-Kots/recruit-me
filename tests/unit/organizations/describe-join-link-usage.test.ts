import { describe, expect, it } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { describeJoinLinkUsage } from "@/lib/helpers/organizations/describe-join-link-usage";
import type { JoinLinkSummary } from "@/lib/types/organizations";

function buildJoinLink(
  useCount: number,
  expiresAt: Date | null,
): JoinLinkSummary {
  return {
    id: "link-1",
    token: "token-1",
    role: OrganizationRole.Member,
    useCount,
    expiresAt,
    createdAt: new Date("2026-09-01T12:00:00Z"),
  };
}

describe("describeJoinLinkUsage", () => {
  it("pluralises an unused link", () => {
    expect(
      describeJoinLinkUsage(buildJoinLink(0, new Date("2026-09-08T12:00:00Z"))),
    ).toBe("Used 0 times · created Sep 1, 2026 · expires Sep 8, 2026");
  });

  it("keeps a single use singular", () => {
    expect(
      describeJoinLinkUsage(buildJoinLink(1, new Date("2026-09-08T12:00:00Z"))),
    ).toBe("Used 1 time · created Sep 1, 2026 · expires Sep 8, 2026");
  });

  it("drops the expiry for a link that never expires", () => {
    expect(describeJoinLinkUsage(buildJoinLink(3, null))).toBe(
      "Used 3 times · created Sep 1, 2026",
    );
  });
});
