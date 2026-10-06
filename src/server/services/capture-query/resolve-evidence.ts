import {
  CAPTURE_EVIDENCE_LINE_INCLUDE,
  CAPTURE_QUERY_MAX_KEYS,
} from "@/lib/constants/capture";
import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import {
  CaptureEvidenceResolutionKind,
  ResolvedEvidenceKind,
} from "@/lib/enums/capture-query";
import { CaptureQueryTooManyKeysError } from "@/lib/errors/capture";
import { parseEvalEvidenceKey } from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import { parseCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { findCaptureKeyRows } from "@/lib/helpers/capture-query/find-capture-key-rows";
import { listCaptureWindowBodyHashes } from "@/lib/helpers/capture-query/list-capture-window-body-hashes";
import { resolveCaptureKeys } from "@/lib/helpers/capture-query/resolve-capture-keys";
import type {
  CaptureEvidenceResolution,
  CaptureView,
  ResolvedEvidence,
} from "@/lib/types/capture-query";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { resolveGithubEvidence } from "@/server/services/assessment-activity/resolve-github-evidence";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveEvidenceInput = {
  assessmentId: string;
  /** The newest ready session record's view, or null when there is none yet. */
  view: CaptureView | null;
  keys: readonly string[];
  database?: DbOrTransaction;
};

type ResolveCaptureEvidenceInput = {
  view: CaptureView;
  keys: readonly string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Resolve capture keys against the view, by key, with a deleted recording's watch times dropped. */
async function resolveCaptureEvidence({
  view,
  keys,
  database,
}: ResolveCaptureEvidenceInput): Promise<
  Map<string, CaptureEvidenceResolution>
> {
  const refs = keys.flatMap((key) => {
    const ref = parseCaptureKey(key);
    return ref === null ? [] : [ref];
  });
  const rows = findCaptureKeyRows({ view, refs });
  const bodies = await loadCaptureBodies({
    scopeId: view.scopeId,
    sha256s: listCaptureWindowBodyHashes({
      rows: [...rows.values()],
      include: CAPTURE_EVIDENCE_LINE_INCLUDE,
    }),
    database,
  });
  const resolutions = resolveCaptureKeys({ view, refs, rows, bodies });

  const isFootageDeleted =
    resolutions.some(
      ({ kind }) => kind === CaptureEvidenceResolutionKind.Observation,
    ) &&
    (
      await readRecordingEvalStamp({
        assessmentId: view.meta.assessmentId,
        database,
      })
    ).settleReason === AssessmentEvalSettleReason.FootageDeleted;
  return new Map(
    resolutions.map((resolution): [string, CaptureEvidenceResolution] => [
      resolution.key,
      isFootageDeleted &&
      resolution.kind === CaptureEvidenceResolutionKind.Observation
        ? { ...resolution, watchAt: null }
        : resolution,
    ]),
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Routed by prefix, so a capture key the view can't answer is Missing and never
// reaches the GitHub resolver, and `C:`, `P:` and `T:` resolve with no record.
/** Resolve evidence keys against the capture view and the assessment's GitHub record, in key order. */
export async function resolveEvidence({
  assessmentId,
  view,
  keys,
  database = dbRead,
}: ResolveEvidenceInput): Promise<ResolvedEvidence[]> {
  if (keys.length > CAPTURE_QUERY_MAX_KEYS) {
    throw new CaptureQueryTooManyKeysError();
  }

  const githubKeys = keys.filter((key) => parseEvalEvidenceKey(key) !== null);
  const captureKeys = keys.filter((key) => !githubKeys.includes(key));
  const [captureByKey, github] = await Promise.all([
    view === null || captureKeys.length === 0
      ? new Map<string, CaptureEvidenceResolution>()
      : resolveCaptureEvidence({ view, keys: captureKeys, database }),
    githubKeys.length === 0
      ? []
      : resolveGithubEvidence({ assessmentId, keys: githubKeys, database }),
  ]);
  const githubByKey = new Map(
    github.map((resolution) => [resolution.key, resolution]),
  );

  return keys.map((key): ResolvedEvidence => {
    const githubResolution = githubByKey.get(key);
    if (githubResolution !== undefined) {
      return {
        kind: ResolvedEvidenceKind.Github,
        resolution: githubResolution,
      };
    }
    return {
      kind: ResolvedEvidenceKind.Capture,
      resolution: captureByKey.get(key) ?? {
        kind: CaptureEvidenceResolutionKind.Missing,
        key,
      },
    };
  });
}
