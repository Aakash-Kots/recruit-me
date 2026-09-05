import { describe, expect, test } from "vitest";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineView } from "@/lib/enums/pipelines";
import {
  buildOrgInvitationRoute,
  buildOrgJoinRoute,
  buildOrgLeadRoute,
  buildOrgPipelineRoute,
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
