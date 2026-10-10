import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import {
  EvalIncidentEvidenceKeyKind,
  IncidentRecordingStatus,
} from "@/lib/enums/eval-incidents";
import type { StoredIncidentMoment } from "@/lib/schemas";
import type { AssessmentEvidenceResolution } from "@/lib/types/assessment-evals";
import type {
  IncidentMomentKeyInput,
  ParsedIncidentEvidenceKey,
  ResolveIncidentEvidenceInput,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INCIDENT_KEY_PATTERN = /^X\d+$/;

// Strict, because `M:` was also a capture prefix: a retired `M:<uuid>` key must
// never read as a moment.
const MOMENT_KEY_PATTERN = /^M:(X\d+):(\d+)$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The `n`th incident's evidence key in time order, counting from 1, such as `X3`. */
export function toIncidentKey(position: number): string {
  return `X${position}`;
}

// `M:` is its own prefix, not `O:`, because an `O:` key holds an L3 observation's
// uuid; the incident key and index keep a moment readable without a lookup.
/** A recording moment's evidence key, such as `M:X3:01`. */
export function toIncidentMomentKey({
  incidentKey,
  index,
}: IncidentMomentKeyInput): string {
  return `M:${incidentKey}:${String(index).padStart(2, "0")}`;
}

/** The incident or moment a Steering evidence key names, or null for any other key. */
export function parseIncidentEvidenceKey(
  key: string,
): ParsedIncidentEvidenceKey | null {
  if (INCIDENT_KEY_PATTERN.test(key)) {
    return { kind: EvalIncidentEvidenceKeyKind.Incident, incidentKey: key };
  }
  const moment = MOMENT_KEY_PATTERN.exec(key);
  if (moment === null) return null;
  const [, incidentKey, index] = moment;
  if (incidentKey === undefined || index === undefined) return null;
  return {
    kind: EvalIncidentEvidenceKeyKind.Moment,
    incidentKey,
    index: Number(index),
  };
}

/** Every footage moment the recording check cited for one incident. */
export function listIncidentMoments(
  incident: StoredEvalIncident,
): StoredIncidentMoment[] {
  const { recording } = incident;
  if (recording?.status !== IncidentRecordingStatus.Observed) return [];
  return Object.values(recording.answers).flatMap((answer) =>
    typeof answer === "object" && answer.moment !== null ? [answer.moment] : [],
  );
}

function resolveIncidentEvidenceKey(
  key: string,
  incidents: readonly StoredEvalIncident[],
): AssessmentEvidenceResolution {
  const parsed = parseIncidentEvidenceKey(key);
  const incident = incidents.find((entry) => entry.key === parsed?.incidentKey);
  if (parsed === null || incident === undefined) {
    return { kind: EvalCitationKind.Unresolved, key };
  }
  if (parsed.kind === EvalIncidentEvidenceKeyKind.Incident) {
    return {
      kind: EvalCitationKind.Incident,
      key,
      incidentKind: incident.evidence.kind,
      startedAt: incident.startedAt,
    };
  }
  const moment = listIncidentMoments(incident).find(
    (entry) => entry.key === key,
  );
  if (moment === undefined) return { kind: EvalCitationKind.Unresolved, key };
  return {
    kind: EvalCitationKind.Moment,
    key,
    incidentKey: incident.key,
    incidentKind: incident.evidence.kind,
    at: new Date(moment.at),
  };
}

/** Resolve each Steering key against the run's incidents; a key naming none of them is unresolved. */
export function resolveIncidentEvidence({
  keys,
  incidents,
}: ResolveIncidentEvidenceInput): AssessmentEvidenceResolution[] {
  return keys.map((key) => resolveIncidentEvidenceKey(key, incidents));
}
