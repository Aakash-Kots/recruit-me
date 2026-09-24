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

  test("picks the active lead furthest through its role, by share of stages", () => {
    const early = { ...buildLead({ leadId: "a", roleName: "Backend", stageName: "Screen" }), stageIndex: 2, stageCount: 6 };
    const late = { ...buildLead({ leadId: "b", roleName: "Infra", stageName: "Offer" }), stageIndex: 2, stageCount: 3 };
    expect(pickHeadlineLead([early, late])?.leadId).toBe("b");
  });

  test("a closed lead further along never outranks an active one", () => {
    const hired = {
      ...buildLead({ leadId: "a", roleName: "Backend", stageName: "Hired", status: LeadStatus.Hired }),
      stageIndex: 3,
    };
    const active = buildLead({ leadId: "b", roleName: "Infra", stageName: "Screen" });
    expect(pickHeadlineLead([hired, active])?.leadId).toBe("b");
  });

  test("a tie keeps list order", () => {
    const first = buildLead({ leadId: "a", roleName: "Backend", stageName: "Screen" });
    const second = buildLead({ leadId: "b", roleName: "Infra", stageName: "Screen" });
    expect(pickHeadlineLead([first, second])?.leadId).toBe("a");
  });

  test("with no active lead, falls back to the first", () => {
    const rejected = buildLead({ leadId: "a", roleName: "Backend", stageName: "Screen", status: LeadStatus.Rejected });
    const withdrawn = buildLead({ leadId: "b", roleName: "Infra", stageName: "Screen", status: LeadStatus.Withdrawn });
    expect(pickHeadlineLead([rejected, withdrawn])?.leadId).toBe("a");
  });
});
