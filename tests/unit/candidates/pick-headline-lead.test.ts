import { describe, expect, test } from "vitest";
import { LeadStatus } from "@/lib/enums/leads";
import { pickHeadlineLead } from "@/lib/helpers/candidates/pick-headline-lead";
import { buildLead } from "./_build-workspace-candidate";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickHeadlineLead", () => {
  test("no leads picks nothing", () => {
    expect(pickHeadlineLead([])).toBeNull();
  });

  test("picks the first active lead, since leads arrive most recently updated first", () => {
    const newer = buildLead({ leadId: "a", roleName: "Backend" });
    const older = buildLead({ leadId: "b", roleName: "Infra" });
    expect(pickHeadlineLead([newer, older])?.leadId).toBe("a");
  });

  test("a more recent decided lead never outranks an active one", () => {
    const hired = buildLead({ leadId: "a", roleName: "Backend", status: LeadStatus.Hired });
    const active = buildLead({ leadId: "b", roleName: "Infra" });
    expect(pickHeadlineLead([hired, active])?.leadId).toBe("b");
  });

  test("with no active lead, falls back to the first", () => {
    const rejected = buildLead({ leadId: "a", roleName: "Backend", status: LeadStatus.Rejected });
    const withdrawn = buildLead({ leadId: "b", roleName: "Infra", status: LeadStatus.Withdrawn });
    expect(pickHeadlineLead([rejected, withdrawn])?.leadId).toBe("a");
  });
});
