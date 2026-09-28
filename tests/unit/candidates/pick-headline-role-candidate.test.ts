import { describe, expect, test } from "vitest";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { pickHeadlineRoleCandidate } from "@/lib/helpers/candidates/pick-headline-role-candidate";
import { buildRoleCandidate } from "./_build-workspace-candidate";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickHeadlineRoleCandidate", () => {
  test("no role candidates picks nothing", () => {
    expect(pickHeadlineRoleCandidate([])).toBeNull();
  });

  test("picks the first active role candidate, since role candidates arrive most recently updated first", () => {
    const newer = buildRoleCandidate({ roleCandidateId: "a", roleName: "Backend" });
    const older = buildRoleCandidate({ roleCandidateId: "b", roleName: "Infra" });
    expect(pickHeadlineRoleCandidate([newer, older])?.roleCandidateId).toBe("a");
  });

  test("a more recent decided role candidate never outranks an active one", () => {
    const hired = buildRoleCandidate({ roleCandidateId: "a", roleName: "Backend", status: RoleCandidateStatus.Hired });
    const active = buildRoleCandidate({ roleCandidateId: "b", roleName: "Infra" });
    expect(pickHeadlineRoleCandidate([hired, active])?.roleCandidateId).toBe("b");
  });

  test("with no active role candidate, falls back to the first", () => {
    const rejected = buildRoleCandidate({ roleCandidateId: "a", roleName: "Backend", status: RoleCandidateStatus.Rejected });
    const withdrawn = buildRoleCandidate({ roleCandidateId: "b", roleName: "Infra", status: RoleCandidateStatus.Withdrawn });
    expect(pickHeadlineRoleCandidate([rejected, withdrawn])?.roleCandidateId).toBe("a");
  });
});
