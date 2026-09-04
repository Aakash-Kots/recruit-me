import { describe, expect, test } from "vitest";
import { OrgSection } from "@/lib/enums/organizations";
import {
  buildOrgInvitationRoute,
  buildOrgJoinRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOrgRoute", () => {
  test("points at the overview when no section is given", () => {
    expect(buildOrgRoute({ slug: "acme" })).toBe("/org/acme");
  });

  test("appends the section as the last segment", () => {
    expect(buildOrgRoute({ slug: "acme", section: OrgSection.Members })).toBe(
      "/org/acme/members",
    );
  });
});

describe("buildOrgJoinRoute", () => {
  test("escapes the token so it survives as one segment", () => {
    expect(buildOrgJoinRoute({ token: "a/b c" })).toBe("/org/join/a%2Fb%20c");
  });
});

describe("buildOrgInvitationRoute", () => {
  test("nests the invitation id under the invitations prefix", () => {
    expect(buildOrgInvitationRoute({ invitationId: "inv-1" })).toBe(
      "/org/invitations/inv-1",
    );
  });
});
