import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CallKind } from "@/lib/enums/calls";
import { StatusTone } from "@/lib/enums/status";
import { describeCandidateNextStep } from "@/lib/helpers/candidates/describe-candidate-next-step";
import type { WorkspaceCandidateCall } from "@/lib/types/candidates";
import { buildAssessment } from "../organizations/_build-overview-inputs";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-23T12:00:00Z");

const NEXT_CALL: WorkspaceCandidateCall = {
  callId: "call-1",
  leadId: "lead-1",
  kind: CallKind.Technical,
  scheduledAt: new Date("2026-09-25T12:00:00Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeCandidateNextStep", () => {
  test("an in-progress assessment reads as due, in green", () => {
    const assessment = buildAssessment({
      id: "a",
      status: AssessmentStatus.InProgress,
      dueAt: new Date("2026-09-30T12:00:00Z"),
    });
    expect(describeCandidateNextStep({ assessment, nextCall: NEXT_CALL, now: NOW })).toEqual({
      tone: StatusTone.Green,
      label: "Rate limiter due in 7 days",
    });
  });

  test("an overdue assessment reads as overdue, in red", () => {
    const assessment = buildAssessment({
      id: "a",
      status: AssessmentStatus.Accepted,
      isOverdue: true,
      dueAt: new Date("2026-09-21T12:00:00Z"),
    });
    expect(describeCandidateNextStep({ assessment, nextCall: null, now: NOW })).toEqual({
      tone: StatusTone.Red,
      label: "Rate limiter overdue by 2 days",
    });
  });

  test("an in-progress assessment with no deadline just says so", () => {
    const assessment = buildAssessment({ id: "a", status: AssessmentStatus.InProgress });
    expect(describeCandidateNextStep({ assessment, nextCall: null, now: NOW })?.label).toBe(
      "Rate limiter in progress",
    );
  });

  test("a submission waits on the workspace, in amber", () => {
    const assessment = buildAssessment({ id: "a", status: AssessmentStatus.Submitted });
    expect(describeCandidateNextStep({ assessment, nextCall: NEXT_CALL, now: NOW })).toEqual({
      tone: StatusTone.Amber,
      label: "Rate limiter submitted · awaiting review",
    });
  });

  test("an open invitation counts down to its expiry", () => {
    const assessment = buildAssessment({
      id: "a",
      status: AssessmentStatus.Invited,
      invitationExpiresAt: new Date("2026-09-23T17:30:00Z"),
    });
    expect(describeCandidateNextStep({ assessment, nextCall: null, now: NOW })?.label).toBe(
      "Rate limiter invitation expires in 5 hours",
    );
  });

  test("a lapsed or legacy invitation says only that it was sent", () => {
    const lapsed = buildAssessment({
      id: "a",
      status: AssessmentStatus.Invited,
      invitationExpiresAt: new Date("2026-09-22T12:00:00Z"),
    });
    const legacy = buildAssessment({ id: "b", status: AssessmentStatus.Invited });
    expect(describeCandidateNextStep({ assessment: lapsed, nextCall: null, now: NOW })?.label).toBe(
      "Rate limiter invitation sent",
    );
    expect(describeCandidateNextStep({ assessment: legacy, nextCall: null, now: NOW })?.label).toBe(
      "Rate limiter invitation sent",
    );
  });

  test("a finished assessment falls through to the next call", () => {
    const assessment = buildAssessment({ id: "a", status: AssessmentStatus.Completed });
    expect(describeCandidateNextStep({ assessment, nextCall: NEXT_CALL, now: NOW })).toEqual({
      tone: StatusTone.Gray,
      label: "Technical call in 2 days",
    });
  });

  test("nothing pending describes nothing", () => {
    const assessment = buildAssessment({ id: "a", status: AssessmentStatus.Declined });
    expect(describeCandidateNextStep({ assessment, nextCall: null, now: NOW })).toBeNull();
    expect(describeCandidateNextStep({ assessment: null, nextCall: null, now: NOW })).toBeNull();
  });
});
