import { describe, expect, test } from "vitest";
import { buildRoleBriefColumns } from "@/lib/helpers/roles/build-role-brief-columns";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";
import { buildRoleBrief } from "./_build-role-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIRST = buildRoleBrief({ id: "brief-first", title: "First" });
const SECOND = buildRoleBrief({ id: "brief-second", title: "Second" });
const OLD = buildRoleBrief({ id: "brief-old", title: "Old" });
const OLDER = buildRoleBrief({ id: "brief-older", title: "Older" });

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleBriefColumns", () => {
  test("keeps the attached briefs in the role's order", () => {
    const columns = buildRoleBriefColumns({
      attached: [SECOND, FIRST],
      issued: [FIRST, SECOND],
      assessments: [],
    });

    expect(columns).toEqual([
      { brief: SECOND, isAttached: true },
      { brief: FIRST, isAttached: true },
    ]);
  });

  test("trails detached briefs that still have assessments, earliest issued first", () => {
    const columns = buildRoleBriefColumns({
      attached: [FIRST],
      issued: [FIRST, OLD, OLDER],
      assessments: [
        buildCohortAssessment({
          id: "a-old",
          briefId: OLD.id,
          milestones: { invitedAt: new Date("2026-08-10T00:00:00Z") },
        }),
        buildCohortAssessment({
          id: "a-older",
          briefId: OLDER.id,
          milestones: { invitedAt: new Date("2026-08-01T00:00:00Z") },
        }),
        buildCohortAssessment({
          id: "a-old-again",
          briefId: OLD.id,
          milestones: { invitedAt: new Date("2026-07-01T00:00:00Z") },
        }),
      ],
    });

    expect(columns).toEqual([
      { brief: FIRST, isAttached: true },
      { brief: OLD, isAttached: false },
      { brief: OLDER, isAttached: false },
    ]);
  });

  test("drops a detached brief with no assessment on the role", () => {
    const columns = buildRoleBriefColumns({
      attached: [FIRST],
      issued: [OLD],
      assessments: [],
    });

    expect(columns).toEqual([{ brief: FIRST, isAttached: true }]);
  });

  test("never repeats an attached brief as a detached column", () => {
    const columns = buildRoleBriefColumns({
      attached: [FIRST],
      issued: [FIRST],
      assessments: [buildCohortAssessment({ briefId: FIRST.id })],
    });

    expect(columns).toEqual([{ brief: FIRST, isAttached: true }]);
  });
});
