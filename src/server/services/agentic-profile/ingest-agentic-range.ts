import { and, eq, isNull, sql } from "drizzle-orm";
import { AGENTIC_TRANSCRIPT_CONTENT_TYPE } from "@/lib/constants/agentic-profile";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import {
  AgenticDeviceUnauthorizedError,
  AgenticOffsetGapError,
  AgenticProjectExcludedError,
  AgenticProjectNotIncludedError,
  AgenticRangeInvalidError,
} from "@/lib/errors/agentic-profile";
import { buildAgenticTranscriptStorageKey } from "@/lib/helpers/agentic-profile/build-agentic-transcript-storage-key";
import { summarizeCondensedRecords } from "@/lib/helpers/agentic-profile/summarize-condensed-records";
import type { AgenticRangeUpload } from "@/lib/schemas";
import type { AgenticRangeAck } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agenticCaptureDevice,
  agenticCaptureProject,
  agenticCaptureSession,
} from "@/server/db/schema";
import { uploadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestAgenticRangeInput = {
  candidateProfileId: string;
  deviceId: string;
  range: AgenticRangeUpload;
  database?: DbOrTransaction;
};

type StoredAgenticSession = {
  id: string;
  acknowledgedOffset: number;
};

type AdvanceAgenticSessionInput = {
  transaction: DbOrTransaction;
  candidateProfileId: string;
  session: StoredAgenticSession;
  range: AgenticRangeUpload;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Records are stored before the offset moves, and a crash between the two leaves an
// object the retry overwrites byte-for-byte. A range of only skipped lines stores nothing.
async function advanceAgenticSession({
  transaction,
  candidateProfileId,
  session,
  range,
}: AdvanceAgenticSessionInput): Promise<AgenticRangeAck> {
  const condensedJsonl = range.records
    .map((record) => `${JSON.stringify(record)}\n`)
    .join("");
  const condensedBody = new TextEncoder().encode(condensedJsonl);
  if (range.records.length > 0) {
    await uploadObject({
      key: buildAgenticTranscriptStorageKey({
        candidateProfileId,
        sessionId: session.id,
        fromOffset: range.fromOffset,
      }),
      body: condensedBody,
      contentType: AGENTIC_TRANSCRIPT_CONTENT_TYPE,
    });
  }

  const summary = summarizeCondensedRecords(range.records);
  const { firstEventAt, lastEventAt } = agenticCaptureSession;
  // least/greatest skip NULLs, so an empty column or a range without timestamps keeps the other side.
  const [advanced] = await transaction
    .update(agenticCaptureSession)
    .set({
      acknowledgedOffset: range.fromOffset + range.consumedBytes,
      condensedBytes: sql`${agenticCaptureSession.condensedBytes} + ${condensedBody.byteLength}`,
      recordCount: sql`${agenticCaptureSession.recordCount} + ${summary.recordCount}`,
      promptCount: sql`${agenticCaptureSession.promptCount} + ${summary.promptCount}`,
      toolUseCount: sql`${agenticCaptureSession.toolUseCount} + ${summary.toolUseCount}`,
      claudeVersion: sql`coalesce(${summary.claudeVersion}, ${agenticCaptureSession.claudeVersion})`,
      model: sql`coalesce(${summary.model}, ${agenticCaptureSession.model})`,
      firstEventAt: sql`least(${firstEventAt}, ${sql.param(summary.firstEventAt, firstEventAt)})`,
      lastEventAt: sql`greatest(${lastEventAt}, ${sql.param(summary.lastEventAt, lastEventAt)})`,
    })
    .where(
      and(
        eq(agenticCaptureSession.id, session.id),
        eq(agenticCaptureSession.acknowledgedOffset, range.fromOffset),
      ),
    )
    .returning({ acknowledgedOffset: agenticCaptureSession.acknowledgedOffset });
  if (advanced) return advanced;

  // A concurrent request for the same range advanced first.
  const [current] = await transaction
    .select({ acknowledgedOffset: agenticCaptureSession.acknowledgedOffset })
    .from(agenticCaptureSession)
    .where(eq(agenticCaptureSession.id, session.id))
    .limit(1);
  return { acknowledgedOffset: current?.acknowledgedOffset ?? range.fromOffset };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The device and project rows are held FOR SHARE until the range commits, so a
// revoke, an exclusion or a delete-all waits for it and then deletes what it wrote.
// The session row is created before the offset check, so its source and device come from the first range.
/** Store one condensed range of a transcript in an included project and advance its session's offset. */
export async function ingestAgenticRange({
  candidateProfileId,
  deviceId,
  range,
  database = db,
}: IngestAgenticRangeInput): Promise<AgenticRangeAck> {
  return database.transaction(async (transaction) => {
    const [device] = await transaction
      .select({ id: agenticCaptureDevice.id })
      .from(agenticCaptureDevice)
      .where(
        and(
          eq(agenticCaptureDevice.id, deviceId),
          isNull(agenticCaptureDevice.revokedAt),
        ),
      )
      .for("share");
    if (!device) throw new AgenticDeviceUnauthorizedError();

    const [project] = await transaction
      .select({
        id: agenticCaptureProject.id,
        status: agenticCaptureProject.status,
      })
      .from(agenticCaptureProject)
      .where(
        and(
          eq(agenticCaptureProject.candidateProfileId, candidateProfileId),
          eq(agenticCaptureProject.projectKey, range.projectKey),
        ),
      )
      .for("share");
    if (project?.status === AgenticCaptureProjectStatus.Excluded) {
      throw new AgenticProjectExcludedError();
    }
    if (project?.status !== AgenticCaptureProjectStatus.Included) {
      throw new AgenticProjectNotIncludedError();
    }

    const ownSession = and(
      eq(agenticCaptureSession.candidateProfileId, candidateProfileId),
      eq(agenticCaptureSession.claudeSessionId, range.claudeSessionId),
      eq(agenticCaptureSession.agentId, range.agentId),
    );
    const sessionColumns = {
      id: agenticCaptureSession.id,
      acknowledgedOffset: agenticCaptureSession.acknowledgedOffset,
      projectId: agenticCaptureSession.projectId,
    };

    if (range.consumedBytes === 0) {
      const [existing] = await transaction
        .select(sessionColumns)
        .from(agenticCaptureSession)
        .where(ownSession)
        .limit(1);
      return { acknowledgedOffset: existing?.acknowledgedOffset ?? 0 };
    }

    const [created] = await transaction
      .insert(agenticCaptureSession)
      .values({
        candidateProfileId,
        projectId: project.id,
        deviceId,
        claudeSessionId: range.claudeSessionId,
        agentId: range.agentId,
        source: range.source,
      })
      .onConflictDoNothing({
        target: [
          agenticCaptureSession.candidateProfileId,
          agenticCaptureSession.claudeSessionId,
          agenticCaptureSession.agentId,
        ],
      })
      .returning(sessionColumns);
    const [session] = created
      ? [created]
      : await transaction
          .select(sessionColumns)
          .from(agenticCaptureSession)
          .where(ownSession)
          .limit(1);
    // A session stays filed under the project it was first captured in, so a
    // device cannot move an excluded project's session into an included one.
    if (!session || session.projectId !== project.id) {
      throw new AgenticRangeInvalidError(
        "This session was captured under a different project",
      );
    }

    if (range.fromOffset < session.acknowledgedOffset) {
      return { acknowledgedOffset: session.acknowledgedOffset };
    }
    if (range.fromOffset > session.acknowledgedOffset) {
      throw new AgenticOffsetGapError(session.acknowledgedOffset);
    }

    return advanceAgenticSession({
      transaction,
      candidateProfileId,
      session,
      range,
    });
  });
}
