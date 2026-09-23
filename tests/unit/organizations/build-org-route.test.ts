import { describe, expect, test } from "vitest";
import {
  OrgAssessmentsTab,
  OrgCandidatesTab,
  OrgSection,
  OrgSettingsTab,
} from "@/lib/enums/organizations";
import { PipelineView } from "@/lib/enums/pipelines";
import {
  buildOrgBriefRoute,
  buildOrgInvitationRoute,
  buildOrgJoinRoute,
  buildOrgLeadRoute,
  buildOrgPipelineRoute,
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

describe("buildOrgPipelineRoute", () => {
  test("points at the board when no view is asked for", () => {
    expect(buildOrgPipelineRoute({ slug: "acme", pipelineId: "pl-1" })).toBe(
      "/org/acme/pipelines/pl-1",
    );
  });

  test("appends the view after the pipeline id", () => {
    expect(
      buildOrgPipelineRoute({
        slug: "acme",
        pipelineId: "pl-1",
        view: PipelineView.Settings,
      }),
    ).toBe("/org/acme/pipelines/pl-1/settings");
  });

  test("escapes the pipeline id so it survives as one segment", () => {
    expect(buildOrgPipelineRoute({ slug: "acme", pipelineId: "a/b" })).toBe(
      "/org/acme/pipelines/a%2Fb",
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
