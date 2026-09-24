import { describe, expect, test } from "vitest";
import {
  OrgAssessmentsTab,
  OrgCandidatesTab,
  OrgSection,
  OrgSettingsTab,
} from "@/lib/enums/organizations";
import { RoleView } from "@/lib/enums/roles";
import {
  buildOrgBriefRoute,
  buildOrgCandidateRoute,
  buildOrgInvitationRoute,
  buildOrgJoinRoute,
  buildOrgLeadRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOrgRoute", () => {
  test("points at the overview when no section is given", () => {
    expect(buildOrgRoute({ slug: "acme" })).toBe("/org/acme");
  });

  test("appends the section as the last segment", () => {
    expect(buildOrgRoute({ slug: "acme", section: OrgSection.Settings })).toBe(
      "/org/acme/settings",
    );
  });
});

describe("buildOrgTabRoute", () => {
  test("appends the tab after its section", () => {
    expect(
      buildOrgTabRoute({
        slug: "acme",
        section: OrgSection.Settings,
        tab: OrgSettingsTab.Members,
      }),
    ).toBe("/org/acme/settings/members");
  });

  test("keeps each section's tabs under that section", () => {
    expect(
      buildOrgTabRoute({
        slug: "acme",
        section: OrgSection.Assessments,
        tab: OrgAssessmentsTab.Briefs,
      }),
    ).toBe("/org/acme/assessments/briefs");
    expect(
      buildOrgTabRoute({
        slug: "acme",
        section: OrgSection.Candidates,
        tab: OrgCandidatesTab.Search,
      }),
    ).toBe("/org/acme/candidates/search");
  });
});

describe("buildOrgBriefRoute", () => {
  test("nests the brief under the Assessments section's Briefs tab", () => {
    expect(buildOrgBriefRoute({ slug: "acme", briefId: "br-1" })).toBe(
      "/org/acme/assessments/briefs/br-1",
    );
  });

  test("escapes the brief id so it survives as one segment", () => {
    expect(buildOrgBriefRoute({ slug: "acme", briefId: "a/b" })).toBe(
      "/org/acme/assessments/briefs/a%2Fb",
    );
  });
});

describe("buildOrgRoleRoute", () => {
  test("points at the board when no view is asked for", () => {
    expect(buildOrgRoleRoute({ slug: "acme", roleId: "pl-1" })).toBe(
      "/org/acme/roles/pl-1",
    );
  });

  test("appends the view after the role id", () => {
    expect(
      buildOrgRoleRoute({
        slug: "acme",
        roleId: "pl-1",
        view: RoleView.Settings,
      }),
    ).toBe("/org/acme/roles/pl-1/settings");
  });

  test("escapes the role id so it survives as one segment", () => {
    expect(buildOrgRoleRoute({ slug: "acme", roleId: "a/b" })).toBe(
      "/org/acme/roles/a%2Fb",
    );
  });
});

describe("buildOrgLeadRoute", () => {
  test("nests the lead id under the workspace leads prefix", () => {
    expect(buildOrgLeadRoute({ slug: "acme", leadId: "ld-1" })).toBe(
      "/org/acme/leads/ld-1",
    );
  });

  test("escapes the lead id so it survives as one segment", () => {
    expect(buildOrgLeadRoute({ slug: "acme", leadId: "a/b" })).toBe(
      "/org/acme/leads/a%2Fb",
    );
  });
});

describe("buildOrgCandidateRoute", () => {
  test("nests the profile id under the workspace candidates prefix", () => {
    expect(
      buildOrgCandidateRoute({ slug: "acme", candidateProfileId: "cp-1" }),
    ).toBe("/org/acme/candidates/cp-1");
  });

  test("carries the chosen assessment as a search param", () => {
    expect(
      buildOrgCandidateRoute({
        slug: "acme",
        candidateProfileId: "cp-1",
        assessmentId: "as-1",
      }),
    ).toBe("/org/acme/candidates/cp-1?assessment=as-1");
  });

  test("escapes the profile id so it survives as one segment", () => {
    expect(
      buildOrgCandidateRoute({ slug: "acme", candidateProfileId: "a/b" }),
    ).toBe("/org/acme/candidates/a%2Fb");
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
