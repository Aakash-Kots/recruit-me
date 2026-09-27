import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  LeadAssessmentMilestone,
  LeadStatus,
  LeadTimelineEntryKind,
} from "@/lib/enums/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
import type { LeadTimelineLead } from "@/lib/types/leads";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACTIVE_LEAD: LeadTimelineLead = {
  leadId: "lead-1",
  status: LeadStatus.Active,
  createdByName: "Rae",
  createdAt: new Date("2026-08-30T10:00:00Z"),
  updatedAt: new Date("2026-08-30T10:00:00Z"),
};

const SUBMITTED_ASSESSMENT = buildCohortAssessment({
  id: "assessment-1",
  status: AssessmentStatus.Submitted,
  briefTitle: "Rate limiter",
  milestones: {
    invitedAt: new Date("2026-09-01T10:00:00Z"),
    acceptedAt: new Date("2026-09-01T11:00:00Z"),
    startedAt: new Date("2026-09-02T10:00:00Z"),
    submittedAt: new Date("2026-09-03T10:00:00Z"),
  },
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildLeadTimeline", () => {
  test("an active lead with no assessments has only its arrival", () => {
    expect(buildLeadTimeline({ lead: ACTIVE_LEAD, assessments: [] })).toEqual([
      {
        id: "lead-1:created",
        kind: LeadTimelineEntryKind.Created,
        occurredAt: ACTIVE_LEAD.createdAt,
        actorName: "Rae",
      },
    ]);
  });

  test("an assessment contributes one entry per milestone it has reached", () => {
    const entries = buildLeadTimeline({
      lead: ACTIVE_LEAD,
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(
      entries.flatMap((entry) =>
        entry.kind === LeadTimelineEntryKind.Assessment ? [entry.milestone] : [],
      ),
    ).toEqual([
      LeadAssessmentMilestone.Submitted,
      LeadAssessmentMilestone.Started,
      LeadAssessmentMilestone.Sent,
    ]);
    expect(entries[0]).toEqual({
      id: "assessment-1:submitted",
      kind: LeadTimelineEntryKind.Assessment,
      occurredAt: SUBMITTED_ASSESSMENT.milestones.submittedAt,
      assessmentId: "assessment-1",
      briefTitle: "Rate limiter",
      milestone: LeadAssessmentMilestone.Submitted,
    });
  });

  test("a decided lead adds its decision, dated by the lead's last update", () => {
    const decidedAt = new Date("2026-09-05T10:00:00Z");
    const [newest] = buildLeadTimeline({
      lead: { ...ACTIVE_LEAD, status: LeadStatus.Hired, updatedAt: decidedAt },
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(newest).toEqual({
      id: "lead-1:status",
      kind: LeadTimelineEntryKind.StatusChanged,
      occurredAt: decidedAt,
      status: LeadStatus.Hired,
    });
  });

  test("orders the newest entry first across the lead and its assessments", () => {
    const entries = buildLeadTimeline({
      lead: ACTIVE_LEAD,
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(entries.map((entry) => entry.id)).toEqual([
      "assessment-1:submitted",
      "assessment-1:started",
      "assessment-1:sent",
      "lead-1:created",
    ]);
  });
});
