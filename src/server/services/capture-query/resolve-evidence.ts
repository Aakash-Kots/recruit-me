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
import { resolveAssessmentEvidence } from "@/server/services/assessment-activity/resolve-assessment-evidence";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveEvidenceInput = {
  view: CaptureView;
  keys: readonly string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A key the view can't answer may still be a pre-capture one (`C:`, `P:`, `T:`,
// `M:` or an older attempt's `E:`), so every such key goes to the legacy resolver.
/** Resolve evidence keys against a capture view, falling back to the pre-capture tables, in key order. */
export async function resolveEvidence({
  view,
  keys,
  database = dbRead,
}: ResolveEvidenceInput): Promise<ResolvedEvidence[]> {
  if (keys.length > CAPTURE_QUERY_MAX_KEYS) {
    throw new CaptureQueryTooManyKeysError();
  }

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
  const captureByKey = new Map(
    resolutions.map((resolution): [string, CaptureEvidenceResolution] => [
      resolution.key,
      isFootageDeleted &&
      resolution.kind === CaptureEvidenceResolutionKind.Observation
        ? { ...resolution, watchAt: null }
        : resolution,
    ]),
  );

  const legacyKeys = keys.filter(
    (key) =>
      (captureByKey.get(key)?.kind ?? CaptureEvidenceResolutionKind.Missing) ===
      CaptureEvidenceResolutionKind.Missing,
  );
  const legacy =
    legacyKeys.length === 0
      ? []
      : await resolveAssessmentEvidence({
          assessmentId: view.meta.assessmentId,
          keys: legacyKeys,
          database,
        });
  const legacyByKey = new Map(
    legacy.map((resolution) => [resolution.key, resolution]),
  );

  return keys.map((key): ResolvedEvidence => {
    const capture = captureByKey.get(key);
    if (
      capture !== undefined &&
      capture.kind !== CaptureEvidenceResolutionKind.Missing
    ) {
      return { kind: ResolvedEvidenceKind.Capture, resolution: capture };
    }
    const fallback = legacyByKey.get(key);
    return fallback === undefined
      ? {
          kind: ResolvedEvidenceKind.Capture,
          resolution: { kind: CaptureEvidenceResolutionKind.Missing, key },
        }
      : { kind: ResolvedEvidenceKind.Legacy, resolution: fallback };
  });
}
