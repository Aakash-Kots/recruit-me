import { describe, expect, test } from "vitest";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import {
  AssessmentSetupStep,
  RoleAssessmentSettingsOrigin,
  RoleAssessmentView,
} from "@/lib/enums/assessments";
import { OrgOnboardingStep } from "@/lib/enums/onboarding";
import { RoleView } from "@/lib/enums/roles";
import {
  buildOrgCandidateRoute,
  buildOrgInvitationRoute,
  buildOrgJoinRoute,
  buildOrgNewRoleAssessmentRoute,
  buildOrgOnboardingRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleAssessmentSettingsRoute,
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
});

describe("buildOrgRoleAssessmentRoute", () => {
  test("nests the assessment's editor under its role", () => {
    expect(
      buildOrgRoleAssessmentRoute({ slug: "acme", roleId: "r-1", roleAssessmentId: "ra-1" }),
    ).toBe("/org/acme/roles/r-1/assessments/ra-1");
  });

  test("appends a nested view after the editor", () => {
    expect(
      buildOrgRoleAssessmentRoute({
        slug: "acme",
        roleId: "r-1",
        roleAssessmentId: "ra-1",
        view: RoleAssessmentView.Insights,
      }),
    ).toBe("/org/acme/roles/r-1/assessments/ra-1/insights");
  });

  test("escapes the ids so each survives as one segment", () => {
    expect(
      buildOrgRoleAssessmentRoute({ slug: "acme", roleId: "a/b", roleAssessmentId: "c/d" }),
    ).toBe("/org/acme/roles/a%2Fb/assessments/c%2Fd");
  });
});

describe("buildOrgRoleRoute", () => {
  test("points at the candidate list when no view is asked for", () => {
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

describe("buildOrgRoleCandidateRoute", () => {
  test("nests the role candidate id under the workspace role candidates prefix", () => {
    expect(buildOrgRoleCandidateRoute({ slug: "acme", roleCandidateId: "ld-1" })).toBe(
      "/org/acme/role-candidates/ld-1",
    );
  });

  test("escapes the role candidate id so it survives as one segment", () => {
    expect(buildOrgRoleCandidateRoute({ slug: "acme", roleCandidateId: "a/b" })).toBe(
      "/org/acme/role-candidates/a%2Fb",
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

describe("buildOrgOnboardingRoute", () => {
  test("places the step after the escaped slug under the onboarding prefix", () => {
    expect(
      buildOrgOnboardingRoute({
        slug: "a b",
        step: OrgOnboardingStep.CompanyContext,
      }),
    ).toBe("/org/onboarding/a%20b/company-context");
  });
});

describe("buildOrgInvitationRoute", () => {
  test("nests the invitation id under the invitations prefix", () => {
    expect(buildOrgInvitationRoute({ invitationId: "inv-1" })).toBe(
      "/org/invitations/inv-1",
    );
  });
});

describe("buildOrgNewRoleAssessmentRoute", () => {
  test("points at the new-assessment page under the role", () => {
    expect(buildOrgNewRoleAssessmentRoute({ slug: "acme", roleId: "r-1" })).toBe(
      "/org/acme/roles/r-1/assessments/new",
    );
  });
});

describe("buildOrgRoleAssessmentSettingsRoute", () => {
  test("points at the settings page with no search params by default", () => {
    expect(
      buildOrgRoleAssessmentSettingsRoute({ slug: "acme", roleId: "r-1", roleAssessmentId: "ra-1" }),
    ).toBe("/org/acme/roles/r-1/assessments/ra-1/settings");
  });

  test("adds the step and the page to return to", () => {
    expect(
      buildOrgRoleAssessmentSettingsRoute({
        slug: "acme",
        roleId: "r-1",
        roleAssessmentId: "ra-1",
        step: AssessmentSetupStep.FollowUp,
        from: RoleAssessmentSettingsOrigin.Role,
      }),
    ).toBe("/org/acme/roles/r-1/assessments/ra-1/settings?step=follow_up&from=role");
  });
});
