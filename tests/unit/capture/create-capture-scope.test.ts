import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, test, vi } from "vitest";
import { ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION } from "@/lib/constants/assessment-follow-ups";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { createCaptureScope } from "@/server/services/capture/create-capture-scope";
import { endCaptureScope } from "@/server/services/capture/end-capture-scope";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-10-02T09:00:00.000Z");

const ENDED_AT = new Date("2026-10-02T10:00:00.000Z");

const ACCEPTED_ATTEMPT = {
  organizationId: "org_1",
  candidateProfileId: "cand_1",
  roleAssessmentId: "ra_1",
  disclosureVersion: AssessmentDisclosureVersion.V8,
  recordingConsentVersion: 2,
  followUpDisclosureVersion: 3,
};

const ASSESSMENT_SUBJECT = {
  kind: CaptureScopeKind.Assessment,
  assessmentId: "asm_1",
} as const;

const FOLLOW_UP_SUBJECT = {
  kind: CaptureScopeKind.FollowUp,
  followUpId: "fu_1",
} as const;

const dialect = new PgDialect();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function recordWrites() {
  return createRecordingDatabase(() => []);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createCaptureScope", () => {
  test("opens an assessment scope with the attempt's owners and versions", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: ASSESSMENT_SUBJECT,
      attempt: ACCEPTED_ATTEMPT,
      startedAt: STARTED_AT,
      database,
    });

    const [insert] = queries();
    expect(insert?.operation).toBe(RecordedOperation.Insert);
    expect(insert?.table).toBe("capture_scope");
    expect(insert?.values).toEqual([
      {
        kind: CaptureScopeKind.Assessment,
        assessmentId: "asm_1",
        followUpId: null,
        organizationId: "org_1",
        candidateProfileId: "cand_1",
        roleAssessmentId: "ra_1",
        disclosureVersion: AssessmentDisclosureVersion.V8,
        recordingConsentVersion: 2,
        startedAt: STARTED_AT,
        endedAt: null,
      },
    ]);
  });

  test("a retried accept keeps the first scope", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: ASSESSMENT_SUBJECT,
      attempt: ACCEPTED_ATTEMPT,
      startedAt: STARTED_AT,
      database,
    });

    expect(queries()[0]).toMatchObject({
      isConflictIgnored: true,
      conflictTarget: ["assessment_id"],
    });
  });

  test("an attempt accepted before disclosures were stamped reads as v1", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: ASSESSMENT_SUBJECT,
      attempt: {
        ...ACCEPTED_ATTEMPT,
        disclosureVersion: null,
        recordingConsentVersion: null,
      },
      startedAt: STARTED_AT,
      database,
    });

    expect(queries()[0]?.values[0]).toMatchObject({
      disclosureVersion: AssessmentDisclosureVersion.V1,
      recordingConsentVersion: null,
    });
  });

  test("a follow-up scope takes the follow-up disclosure for both versions", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: FOLLOW_UP_SUBJECT,
      attempt: ACCEPTED_ATTEMPT,
      startedAt: STARTED_AT,
      database,
    });

    expect(queries()[0]).toMatchObject({
      conflictTarget: ["follow_up_id"],
      values: [
        expect.objectContaining({
          kind: CaptureScopeKind.FollowUp,
          assessmentId: null,
          followUpId: "fu_1",
          disclosureVersion: 3,
          recordingConsentVersion: 3,
        }),
      ],
    });
  });

  test("a follow-up on an attempt without its disclosure takes the current one", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: FOLLOW_UP_SUBJECT,
      attempt: { ...ACCEPTED_ATTEMPT, followUpDisclosureVersion: null },
      startedAt: STARTED_AT,
      database,
    });

    expect(queries()[0]?.values[0]).toMatchObject({
      disclosureVersion: ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION,
      recordingConsentVersion: ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION,
    });
  });

  test("a scope for work that already ended is opened ended", async () => {
    const { database, queries } = recordWrites();

    await createCaptureScope({
      subject: ASSESSMENT_SUBJECT,
      attempt: ACCEPTED_ATTEMPT,
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      database,
    });

    expect(queries()[0]?.values[0]).toMatchObject({ endedAt: ENDED_AT });
  });
});

describe("endCaptureScope", () => {
  test("moves the end only later, and never before the start", async () => {
    const { database, queries } = recordWrites();

    await endCaptureScope({
      subject: ASSESSMENT_SUBJECT,
      endedAt: ENDED_AT,
      database,
    });

    const [update] = queries();
    expect(update?.operation).toBe(RecordedOperation.Update);
    expect(update?.table).toBe("capture_scope");
    const endedAt = dialect.sqlToQuery(update?.set?.endedAt as SQL);
    expect(endedAt.sql).toBe(
      'greatest("capture_scope"."ended_at", $1, "capture_scope"."started_at")',
    );
    expect(endedAt.params).toEqual([ENDED_AT.toISOString()]);
    expect(update && toWhereParams(update)).toEqual(["asm_1"]);
  });

  test("ends a follow-up's scope by its follow-up id", async () => {
    const { database, queries } = recordWrites();

    await endCaptureScope({
      subject: FOLLOW_UP_SUBJECT,
      endedAt: ENDED_AT,
      database,
    });

    const [update] = queries();
    expect(update?.where && dialect.sqlToQuery(update.where).sql).toContain(
      '"capture_scope"."follow_up_id"',
    );
    expect(update && toWhereParams(update)).toEqual(["fu_1"]);
  });
});
