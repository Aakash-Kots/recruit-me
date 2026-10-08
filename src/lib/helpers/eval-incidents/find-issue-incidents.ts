import {
  EVAL_INCIDENT_TRACED_ISSUE_CATEGORIES,
  EVAL_INCIDENT_TRACED_ISSUE_CONFIDENCES,
  EVAL_INCIDENT_TRACED_ISSUE_SEVERITIES,
} from "@/lib/constants/eval-incidents";
import { EvalIncidentKind, EvalLineAuthor } from "@/lib/enums/eval-incidents";
import {
  toCodeChangeTime,
  toIncidentTurnContext,
  toRootTurnId,
} from "@/lib/helpers/eval-incidents/incident-context";
import type { StoredCodeEvalIssue } from "@/lib/schemas";
import type { CodeChangeRow } from "@/lib/types/capture";
import type {
  CandidateIncident,
  HeadLineWalk,
  SteeringInputs,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MostlyRemovedLaterInput = {
  walk: HeadLineWalk;
  change: CodeChangeRow;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a Code issue is severe and sure enough to trace back to a moment. */
export function isTracedCodeIssue(issue: StoredCodeEvalIssue): boolean {
  return (
    EVAL_INCIDENT_TRACED_ISSUE_SEVERITIES.has(issue.severity) &&
    EVAL_INCIDENT_TRACED_ISSUE_CATEGORIES.has(issue.category) &&
    EVAL_INCIDENT_TRACED_ISSUE_CONFIDENCES.has(issue.confidence)
  );
}

/** Whether later changes, any origin, removed at least half of a change's added lines. */
function isMostlyRemovedLater({
  walk,
  change,
}: MostlyRemovedLaterInput): boolean {
  const removed = walk.consumptions
    .filter((consumption) => consumption.changeId === change.id)
    .reduce((total, consumption) => total + consumption.count, 0);
  return change.linesAdded > 0 && removed * 2 >= change.linesAdded;
}

/** Traced Code issues whose cited lines the agent put at the head, at the turn that wrote most of them. */
export function findShippedIssues(inputs: SteeringInputs): CandidateIncident[] {
  return inputs.attributedIssues.flatMap(
    ({ issue, attribution, majorityChange }): CandidateIncident[] => {
      // A mixed issue is the agent's only when the agent wrote some of its lines;
      // a mix of the candidate's and unknown lines says nothing about the agent.
      const isAgentShipped =
        attribution.author === EvalLineAuthor.Agent ||
        (attribution.author === EvalLineAuthor.Mixed &&
          attribution.lineCounts[EvalLineAuthor.Agent] > 0);
      if (
        !isTracedCodeIssue(issue) ||
        !isAgentShipped ||
        majorityChange === null
      ) {
        return [];
      }
      const at =
        toCodeChangeTime(majorityChange) ?? inputs.record.meta.startedAt;
      const context = toIncidentTurnContext({
        inputs,
        turnId: toRootTurnId({
          turnId: majorityChange.turnId,
          sessionId: majorityChange.sessionId,
          nesting: inputs.nesting,
        }),
        at,
      });
      return [
        {
          kind: EvalIncidentKind.ShippedIssue,
          startedAt: at,
          endedAt: context.endedAt,
          sessionId: context.sessionId,
          codeChangeIds: [majorityChange.id],
          codeIssueId: issue.id,
          anchorId: issue.id,
          evidence: {
            ...context.base,
            kind: EvalIncidentKind.ShippedIssue,
            issueId: issue.id,
            title: issue.title,
            severity: issue.severity,
            category: issue.category,
            citations: issue.citations,
            attribution,
            revertedLater: isMostlyRemovedLater({
              walk: inputs.walk,
              change: majorityChange,
            }),
          },
        },
      ];
    },
  );
}
