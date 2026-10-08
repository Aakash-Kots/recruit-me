import {
  CodeEvalIssuesInputStatus,
  EvalLineAuthor,
} from "@/lib/enums/eval-incidents";
import {
  findEvalIncidents,
  selectIncidents,
} from "@/lib/helpers/eval-incidents/find-eval-incidents";
import { isTracedCodeIssue } from "@/lib/helpers/eval-incidents/find-issue-incidents";
import {
  listIncidentBodySha256s,
  toSteeringInputs,
} from "@/lib/helpers/eval-incidents/steering-inputs";
import type {
  BuildEvalIncidentsInput,
  BuiltEvalIncidents,
  CodeEvalIssuesInput,
} from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadCodeEvalIssues } from "@/server/services/assessment-evals/load-code-eval-issues";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { insertEvalIncidents } from "@/server/services/eval-incidents/insert-eval-incidents";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildEvalIncidentsServiceInput = BuildEvalIncidentsInput & {
  database?: DbOrTransaction;
};

type PinnedCodeIssuesInput = {
  current: CodeEvalIssuesInput;
  codeAttempt: number | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A Code re-run started after the pin holds issues this run never pinned, so
// they read as missing; the stale-upstream re-run picks up the rest.
function toPinnedCodeIssues({
  current,
  codeAttempt,
}: PinnedCodeIssuesInput): CodeEvalIssuesInput {
  if (codeAttempt === null)
    return { status: CodeEvalIssuesInputStatus.NotEnabled };
  return current.status !== CodeEvalIssuesInputStatus.NotEnabled &&
    current.attempt === codeAttempt
    ? current
    : { status: CodeEvalIssuesInputStatus.Missing, attempt: codeAttempt };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No model is called: the incidents are found by rule from the frozen record,
// so a replay stores the same rows once.
/** Find, cap and store a Steering attempt's incidents from its pinned record and Code's issues. */
export async function buildEvalIncidents({
  runId,
  attempt,
  sessionRecordId,
  assessmentId,
  headSha,
  codeAttempt,
  database = db,
}: BuildEvalIncidentsServiceInput): Promise<BuiltEvalIncidents> {
  const { scopeId, record } = await loadSessionRecord({
    sessionRecordId,
    database,
  });
  const codeIssues = toPinnedCodeIssues({
    current: await loadCodeEvalIssues({ assessmentId, headSha, database }),
    codeAttempt,
  });
  const bodies = await loadCaptureBodies({
    scopeId,
    sha256s: listIncidentBodySha256s(record),
    database,
  });

  const inputs = toSteeringInputs({ record, bodies, codeIssues });
  const { incidents, droppedByKind } = selectIncidents(
    findEvalIncidents(inputs),
  );
  await insertEvalIncidents({ runId, attempt, incidents, database });

  return {
    incidentCount: incidents.length,
    droppedByKind,
    untracedIssueCount: inputs.attributedIssues.filter(
      ({ issue, attribution }) =>
        isTracedCodeIssue(issue) &&
        attribution.author === EvalLineAuthor.Unknown,
    ).length,
    issueAuthors: Object.fromEntries(
      inputs.attributedIssues.map(({ issue, attribution }) => [
        issue.id,
        attribution.author,
      ]),
    ),
    codeIssuesStatus: codeIssues.status,
  };
}
