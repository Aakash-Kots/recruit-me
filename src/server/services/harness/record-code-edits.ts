import { and, eq } from "drizzle-orm";
import { CodeEditStatus } from "@/lib/enums/harness";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { mergeCodeEdit } from "@/lib/helpers/harness/merge-code-edit";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import type { CodeEditUpsert } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentCodeEdit } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCodeEditInput = {
  assessmentId: string;
  agentSessionId: string;
  worktreeId: string;
  provider: AgentProviderKind;
  edit: CodeEditUpsert;
  database?: DbOrTransaction;
};

type RejectPendingCodeEditsInput = {
  agentSessionId: string;
  resolvedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A proposal and its outcome arrive as separate hooks in either order, so the
// row is created by whichever lands first and updated in place by the other;
// it is never replaced, since later attribution references its id.
/** Insert or advance one edit's ledger row from a hook's view of it. */
export async function recordCodeEdit({
  assessmentId,
  agentSessionId,
  worktreeId,
  provider,
  edit,
  database = db,
}: RecordCodeEditInput): Promise<void> {
  const inserted = await database
    .insert(assessmentCodeEdit)
    .values({ ...edit, assessmentId, agentSessionId, worktreeId, provider })
    .onConflictDoNothing({
      target: [assessmentCodeEdit.assessmentId, assessmentCodeEdit.clientEditId],
    })
    .returning({ id: assessmentCodeEdit.id });
  if (inserted.length > 0) return;

  const [existing] = await database
    .select({
      id: assessmentCodeEdit.id,
      status: assessmentCodeEdit.status,
      proposedAt: assessmentCodeEdit.proposedAt,
      patch: assessmentCodeEdit.patch,
      proposedPatch: assessmentCodeEdit.proposedPatch,
    })
    .from(assessmentCodeEdit)
    .where(
      and(
        eq(assessmentCodeEdit.assessmentId, assessmentId),
        eq(assessmentCodeEdit.clientEditId, edit.clientEditId),
      ),
    )
    .for("update");
  if (!existing) return;

  const changes = mergeCodeEdit({
    existing: { ...existing, status: toCodeEditStatus(existing.status) },
    incoming: edit,
  });
  if (!changes) return;
  await database
    .update(assessmentCodeEdit)
    .set(changes)
    .where(eq(assessmentCodeEdit.id, existing.id));
}

// Scoped to one session so a parent's turn ending never sweeps a background
// sub-agent whose edits are still in flight; that child is swept by its own stop.
/** Settle a session's still-proposed edits as rejected once its turn has ended. */
export async function rejectPendingCodeEdits({
  agentSessionId,
  resolvedAt,
  database = db,
}: RejectPendingCodeEditsInput): Promise<void> {
  await database
    .update(assessmentCodeEdit)
    .set({ status: CodeEditStatus.Rejected, resolvedAt })
    .where(
      and(
        eq(assessmentCodeEdit.agentSessionId, agentSessionId),
        eq(assessmentCodeEdit.status, CodeEditStatus.Proposed),
      ),
    );
}
