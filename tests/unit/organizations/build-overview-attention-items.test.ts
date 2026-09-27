import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { OverviewAttentionKind } from "@/lib/enums/organizations";
import { buildOverviewAttentionItems } from "@/lib/helpers/organizations/build-overview-attention-items";
import { buildAssessment } from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewAttentionItems", () => {
  test("lists a submitted assessment from when it was submitted", () => {
    const submittedAt = new Date("2026-09-08T09:00:00Z");
    const items = buildOverviewAttentionItems({
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Submitted, submittedAt }),
      ],
    });
    expect(items.map((item) => [item.kind, item.since])).toEqual([
      [OverviewAttentionKind.AssessmentSubmitted, submittedAt],
    ]);
  });

  test("falls back to the last update when a submission has no timestamp", () => {
    const updatedAt = new Date("2026-09-07T00:00:00Z");
    const [item] = buildOverviewAttentionItems({
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Submitted, updatedAt }),
      ],
    });
    expect(item?.since).toEqual(updatedAt);
  });

  test("dates an overdue started assessment from its deadline", () => {
    const dueAt = new Date("2026-09-09T00:00:00Z");
    const [item] = buildOverviewAttentionItems({
      assessments: [
        buildAssessment({
          id: "a1",
          status: AssessmentStatus.InProgress,
          isOverdue: true,
          dueAt,
        }),
      ],
    });
    expect(item?.kind).toBe(OverviewAttentionKind.AssessmentOverdue);
    expect(item?.since).toEqual(dueAt);
  });

  test("dates an overdue invitation from when it lapsed, not the work deadline", () => {
    const invitationExpiresAt = new Date("2026-09-05T00:00:00Z");
    const [item] = buildOverviewAttentionItems({
      assessments: [
        buildAssessment({
          id: "a1",
          status: AssessmentStatus.Invited,
          isOverdue: true,
          dueAt: new Date("2026-09-09T00:00:00Z"),
          invitationExpiresAt,
        }),
      ],
    });
    expect(item?.since).toEqual(invitationExpiresAt);
  });

  test("leaves on-time and closed assessments out", () => {
    expect(
      buildOverviewAttentionItems({
        assessments: [
          buildAssessment({ id: "a1", status: AssessmentStatus.InProgress }),
          buildAssessment({ id: "a2", status: AssessmentStatus.Completed }),
          buildAssessment({ id: "a3", status: AssessmentStatus.Cancelled }),
        ],
      }),
    ).toEqual([]);
  });

  test("puts the longest wait first across every kind", () => {
    const items = buildOverviewAttentionItems({
      assessments: [
        buildAssessment({
          id: "submitted",
          status: AssessmentStatus.Submitted,
          submittedAt: new Date("2026-09-09T00:00:00Z"),
        }),
        buildAssessment({
          id: "overdue",
          status: AssessmentStatus.Accepted,
          isOverdue: true,
          dueAt: new Date("2026-09-03T00:00:00Z"),
        }),
      ],
    });
    expect(items.map((item) => item.kind)).toEqual([
      OverviewAttentionKind.AssessmentOverdue,
      OverviewAttentionKind.AssessmentSubmitted,
    ]);
  });
});
