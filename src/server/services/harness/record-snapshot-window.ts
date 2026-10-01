import { and, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import { CodeEditOrigin, CodeEditStatus } from "@/lib/enums/harness";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { classifySnapshotWindow } from "@/lib/helpers/harness/classify-snapshot-window";
import { splitSnapshotPatch } from "@/lib/helpers/harness/split-snapshot-patch";
import { subtractExplainedHunks } from "@/lib/helpers/harness/subtract-explained-hunks";
import { toSnapshotCodeEdits } from "@/lib/helpers/harness/to-snapshot-code-edits";
import type { HarnessSnapshotUpload } from "@/lib/schemas";
import type { ExplainingCodeEdit } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentCodeEdit, assessmentWorktree } from "@/server/db/schema";
import { ensureHarnessAgentSession } from "@/server/services/harness/ensure-harness-agent-session";
import { sendActivityMetricsRollup } from "@/server/services/workbench/send-activity-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordSnapshotWindowInput = {
  assessmentId: string;
  upload: HarnessSnapshotUpload;
  /** Which coding agent ran the hook, resolved from the request User-Agent. */
  provider: AgentProviderKind;
  receivedAt: Date;
};

type LoadExplainingEditsInput = {
  worktreeId: string;
  since: Date | null;
  database: DbOrTransaction;
};

type AdvanceLastSnapshotInput = {
  worktreeId: string;
  receivedAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LANDED_STATUSES = [CodeEditStatus.Applied, CodeEditStatus.Modified];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// By worktree and time rather than by session, so an interrupted turn's edits,
// a background sub-agent's, and a second session's in the same checkout all count.
async function loadExplainingEdits({
  worktreeId,
  since,
  database,
}: LoadExplainingEditsInput): Promise<ExplainingCodeEdit[]> {
  return database
    .select({ path: assessmentCodeEdit.path, patch: assessmentCodeEdit.patch })
    .from(assessmentCodeEdit)
    .where(
      and(
        eq(assessmentCodeEdit.worktreeId, worktreeId),
        eq(assessmentCodeEdit.origin, CodeEditOrigin.AgentTool),
        inArray(assessmentCodeEdit.status, LANDED_STATUSES),
        since === null ? undefined : gt(assessmentCodeEdit.resolvedAt, since),
      ),
    );
}

// Forward only, so an upload the network delivered late never rewinds the window.
async function advanceLastSnapshot({
  worktreeId,
  receivedAt,
  database,
}: AdvanceLastSnapshotInput): Promise<void> {
  await database
    .update(assessmentWorktree)
    .set({ lastSnapshotAt: receivedAt })
    .where(
      and(
        eq(assessmentWorktree.id, worktreeId),
        or(
          isNull(assessmentWorktree.lastSnapshotAt),
          lt(assessmentWorktree.lastSnapshotAt, receivedAt),
        ),
      ),
    );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Snapshot rows are written once and never merged, unlike an agent-tool row a
// later hook advances; a redelivered upload derives the same ids and inserts nothing.
/** Record the changes one working-tree snapshot window holds beyond the agent's own edits. */
export async function recordSnapshotWindow({
  assessmentId,
  upload,
  provider,
  receivedAt,
}: RecordSnapshotWindowInput): Promise<void> {
  const { event } = upload;
  const insertedCount = await db.transaction(async (tx) => {
    const session = await ensureHarnessAgentSession({
      assessmentId,
      session: {
        providerSessionId: event.session_id,
        provider,
        worktreePath: event.cwd,
        gitContext: {
          worktreeKey: upload.worktreeKey,
          worktreeRootName: upload.worktreeRootName,
          branchName: upload.branchName,
          headSha: upload.headSha,
          baseBranchName: upload.baseBranchName,
          mergeBaseSha: upload.mergeBaseSha,
        },
      },
      database: tx,
    });
    if (!session) return 0;

    const [worktree] = await tx
      .select({ lastSnapshotAt: assessmentWorktree.lastSnapshotAt })
      .from(assessmentWorktree)
      .where(eq(assessmentWorktree.id, session.worktreeId))
      .for("update");
    const files = upload.headMoved
      ? []
      : splitSnapshotPatch({
          patch: upload.patch,
          truncated: upload.patchTruncated,
        });
    if (files.length === 0) {
      await advanceLastSnapshot({
        worktreeId: session.worktreeId,
        receivedAt,
        database: tx,
      });
      return 0;
    }

    const origin = classifySnapshotWindow({
      boundary: upload.boundary,
      prevBoundary: upload.prevBoundary,
    });
    const explainingEdits = await loadExplainingEdits({
      worktreeId: session.worktreeId,
      since: worktree?.lastSnapshotAt ?? null,
      database: tx,
    });
    const edits = await toSnapshotCodeEdits({
      files: subtractExplainedHunks({ files, explainingEdits }),
      origin,
      windowKey: [
        upload.worktreeKey,
        upload.prevTree ?? "",
        upload.tree,
        upload.boundary,
        event.session_id,
        event.prompt_id ?? "",
      ].join("|"),
    });
    const isAgentShell = origin === CodeEditOrigin.AgentShell;
    const inserted =
      edits.length === 0
        ? []
        : await tx
            .insert(assessmentCodeEdit)
            .values(
              edits.map((edit) => ({
                ...edit,
                assessmentId,
                worktreeId: session.worktreeId,
                agentSessionId: isAgentShell ? session.id : null,
                // The session's own provider: the script's curl names no agent.
                provider: isAgentShell ? session.provider : null,
                status: CodeEditStatus.Applied,
                promptId: event.prompt_id ?? null,
                resolvedAt: receivedAt,
              })),
            )
            .onConflictDoNothing({
              target: [
                assessmentCodeEdit.assessmentId,
                assessmentCodeEdit.clientEditId,
              ],
            })
            .returning({ id: assessmentCodeEdit.id });

    await advanceLastSnapshot({
      worktreeId: session.worktreeId,
      receivedAt,
      database: tx,
    });
    return inserted.length;
  });

  if (insertedCount > 0) {
    void sendActivityMetricsRollup({ assessmentId, receivedAt });
  }
}
