import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  ASSESSMENT_EVAL_RUN_STATUS_NOTES,
  CODE_DIMENSION_DEFINITIONS,
} from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { buildEvalCodeCitationHref } from "@/lib/helpers/assessment-evals/build-eval-code-citation-href";
import { isEvalPromptStale } from "@/lib/helpers/assessment-evals/is-eval-prompt-stale";
import { isEvalReleased } from "@/lib/helpers/assessment-evals/is-eval-released";
import { isEvalUpstreamChanged } from "@/lib/helpers/assessment-evals/is-eval-upstream-changed";
import { resolveEvalDimensions } from "@/lib/helpers/assessment-evals/resolve-eval-dimensions";
import type {
  AssessmentEvalCitationView,
  AssessmentEvalClaimView,
  AssessmentEvalDimensionView,
  AssessmentEvalRunMeta,
  AssessmentEvalRunView,
  CriterionVerdictView,
  EvalCalibrationLevels,
  EvalCitation,
  EvalDimensionDefinition,
  StoredEvalFinding,
  StoredEvalRunRecord,
  ToAssessmentEvalRunViewInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Resolve one stored citation for display, linking code, commits and pull requests. */
function toCitationView(
  citation: EvalCitation,
  input: ToAssessmentEvalRunViewInput,
): AssessmentEvalCitationView {
  const { headSha, repositoryHtmlUrl, resolutions } = input;
  if (typeof citation !== "string" && "startLine" in citation) {
    return {
      kind: EvalCitationKind.CodeLines,
      ...citation,
      href: buildEvalCodeCitationHref({
        repositoryHtmlUrl,
        headSha,
        path: citation.path,
        lines: { start: citation.startLine, end: citation.endLine },
      }),
    };
  }
  if (typeof citation !== "string") {
    return {
      kind: EvalCitationKind.Code,
      ...citation,
      href: buildEvalCodeCitationHref({
        repositoryHtmlUrl,
        headSha,
        path: citation.path,
        lines: null,
      }),
    };
  }
  const resolution = resolutions.get(citation) ?? {
    kind: EvalCitationKind.Unresolved,
    key: citation,
  };
  switch (resolution.kind) {
    case EvalCitationKind.Commit:
      return {
        ...resolution,
        href:
          repositoryHtmlUrl === null
            ? null
            : `${repositoryHtmlUrl}/commit/${resolution.sha}`,
      };
    case EvalCitationKind.PullRequest:
      return {
        ...resolution,
        href:
          repositoryHtmlUrl === null
            ? null
            : `${repositoryHtmlUrl}/pull/${resolution.number}`,
      };
    default:
      return resolution;
  }
}

/** Resolve every citation of each stored strength or concern. */
function toClaimViews(
  findings: readonly StoredEvalFinding[] | null,
  input: ToAssessmentEvalRunViewInput,
): AssessmentEvalClaimView[] {
  return (findings ?? []).map((finding) => ({
    text: finding.text,
    citations: finding.citations.map((citation) =>
      toCitationView(citation, input),
    ),
  }));
}

/** Resolve every citation of each stored criterion verdict, keeping pinned order. */
function toCriterionViews(
  input: ToAssessmentEvalRunViewInput,
): CriterionVerdictView[] | null {
  if (input.run.criteria === null) return null;
  return input.run.criteria.map((criterion) => ({
    id: criterion.id,
    verdict: criterion.verdict,
    rationale: criterion.rationale,
    citations: criterion.citations.map((citation) =>
      toCitationView(citation, input),
    ),
  }));
}

// Dimensions come from the row, not the profile, so a run shows what it was
// graded on. Code labels come from the whole catalog, so a run graded under an
// earlier profile version keeps its labels; unknown keys sort last, unlabelled.
/** The stored dimensions in the order the run's profile defines them, with each level's descriptor unless levels are hidden. */
function toDimensionViews(
  input: ToAssessmentEvalRunViewInput,
  isInCalibration: boolean,
): AssessmentEvalDimensionView[] {
  const ordered = resolveEvalDimensions({
    eval: input.run.eval,
    codeTaskType: input.run.codeTaskType,
  });
  const definitions: readonly EvalDimensionDefinition<string>[] =
    input.run.eval === AssessmentEval.Code
      ? Object.values(CODE_DIMENSION_DEFINITIONS)
      : ordered;
  const rankOf = (key: string) => {
    const index = ordered.findIndex((definition) => definition.key === key);
    return index === -1 ? ordered.length : index;
  };
  return [...(input.run.dimensions ?? [])]
    .sort((left, right) => rankOf(left.key) - rankOf(right.key))
    .map((dimension) => {
      const definition = definitions.find(
        (entry) => entry.key === dimension.key,
      );
      const level = isInCalibration ? null : dimension.level;
      return {
        key: dimension.key,
        label: definition?.label ?? dimension.key,
        level,
        descriptor:
          level === null
            ? null
            : (definition?.levelDescriptors[level - 1] ?? null),
        rationale: dimension.rationale,
        citations: dimension.citations.map((citation) =>
          toCitationView(citation, input),
        ),
        rate: dimension.rate ?? null,
      };
    });
}

// A completed row without a level or summary breaks R1's store contract, so it
// reads as failed rather than as a result with nothing in it. An eval in
// calibration carries no level anywhere, earlier attempts included.
/** Build the display view of one stored run, resolving every citation it holds. */
export function toAssessmentEvalRunView(
  input: ToAssessmentEvalRunViewInput,
): AssessmentEvalRunView {
  const { run, headSha, repositoryHtmlUrl, earlierAttempts, headRuns } = input;
  const isReleased = isEvalReleased(run.eval);
  const meta: AssessmentEvalRunMeta = {
    runId: run.id,
    attempt: run.attempt,
    modelId: run.modelId,
    providerSlug: run.providerSlug,
    promptVersion: run.promptVersion,
    codeProfile:
      run.codeTaskType === null || run.profileVersion === null
        ? null
        : {
            codeTaskType: run.codeTaskType,
            profileVersion: run.profileVersion,
          },
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    baseSha: run.baseSha,
    wasTruncated: run.wasTruncated,
    unreviewedPaths: run.unreviewedPaths.map((path) => ({
      path,
      href: buildEvalCodeCitationHref({
        repositoryHtmlUrl,
        headSha,
        path,
        lines: null,
      }),
    })),
    earlierAttempts: isReleased
      ? earlierAttempts
      : earlierAttempts.map((attempt) => ({ ...attempt, level: null })),
    isUpstreamChanged: isEvalUpstreamChanged({
      eval: run.eval,
      upstreamAttempts: run.upstreamAttempts,
      headRuns,
    }),
    narrativePromptVersion: run.narrativePromptVersion,
    recordingPromptVersion: run.recordingPromptVersion,
    sessionRecordId: run.sessionRecordId,
    upstreamAttempts: run.upstreamAttempts,
  };

  switch (run.status) {
    case AssessmentEvalRunStatus.Pending:
    case AssessmentEvalRunStatus.Running:
      return { ...meta, status: run.status };
    case AssessmentEvalRunStatus.Completed: {
      const completed = {
        ...meta,
        status: run.status,
        strengths: toClaimViews(run.strengths, input),
        concerns: toClaimViews(run.concerns, input),
        criteria: toCriterionViews(input),
        isPromptStale: isEvalPromptStale(run),
        coverage: run.coverage,
        incidents: input.incidents,
      };
      if (!isReleased) {
        if (run.summary === null) {
          return {
            ...meta,
            status: AssessmentEvalRunStatus.Failed,
            error: "The stored result is incomplete.",
          };
        }
        return {
          ...completed,
          isInCalibration: true,
          level: null,
          levelLabel: null,
          summary: run.summary,
          dimensions: toDimensionViews(input, true),
        };
      }
      const levelLabel =
        run.level === null
          ? undefined
          : ASSESSMENT_EVAL_LEVEL_LABELS[run.level - 1];
      if (
        run.level === null ||
        levelLabel === undefined ||
        run.summary === null
      ) {
        return {
          ...meta,
          status: AssessmentEvalRunStatus.Failed,
          error: "The stored result is incomplete.",
        };
      }
      return {
        ...completed,
        isInCalibration: false,
        level: run.level,
        levelLabel,
        summary: run.summary,
        dimensions: toDimensionViews(input, false),
      };
    }
    case AssessmentEvalRunStatus.CitationFailed:
    case AssessmentEvalRunStatus.Failed:
      return {
        ...meta,
        status: run.status,
        error: run.error ?? ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status],
      };
    case AssessmentEvalRunStatus.Skipped:
    case AssessmentEvalRunStatus.NotAssessable:
      return {
        ...meta,
        status: run.status,
        reason: run.summary ?? ASSESSMENT_EVAL_RUN_STATUS_NOTES[run.status],
      };
  }
}

/** The levels a completed run of an eval in calibration stored, for the inspector alone; null for any other run. */
export function toEvalCalibrationLevels(
  run: StoredEvalRunRecord,
): EvalCalibrationLevels | null {
  if (
    isEvalReleased(run.eval) ||
    run.status !== AssessmentEvalRunStatus.Completed ||
    run.level === null
  ) {
    return null;
  }
  const definitions = resolveEvalDimensions({
    eval: run.eval,
    codeTaskType: run.codeTaskType,
  });
  return {
    level: run.level,
    dimensions: (run.dimensions ?? []).map((dimension) => ({
      key: dimension.key,
      label:
        definitions.find((definition) => definition.key === dimension.key)
          ?.label ?? dimension.key,
      level: dimension.level,
    })),
  };
}
