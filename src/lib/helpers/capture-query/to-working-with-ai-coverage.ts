import { HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION } from "@/lib/constants/harness";
import { AgentSpanKind, CaptureSource } from "@/lib/enums/capture";
import { ClaudeConfigChangeSource } from "@/lib/enums/harness";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import type {
  ToWorkingWithAiCoverageInput,
  WorkingWithAiCoverage,
} from "@/lib/types/capture-query";
import type { MidSessionSettingsChange } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETTINGS_SOURCES: ReadonlySet<string> = new Set(
  Object.values(ClaudeConfigChangeSource),
);

const SETTINGS_DIRECTORY_SEGMENT = "/.claude/";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The span keeps the candidate's absolute path; only the part from `.claude/`
// on is shown, so no home directory or username leaves the record.
/** The earliest project or local settings change, since every later turn ran under edited settings. */
function toMidSessionSettingsChange(
  spans: ToWorkingWithAiCoverageInput["spans"],
): MidSessionSettingsChange | null {
  const earliest = spans
    .flatMap(({ detail, startedAt }) =>
      detail.kind === AgentSpanKind.ConfigChange &&
      SETTINGS_SOURCES.has(detail.source)
        ? [{ filePath: detail.filePath, startedAt }]
        : [],
    )
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    )[0];
  if (earliest === undefined) return null;
  const segmentAt = earliest.filePath?.lastIndexOf(SETTINGS_DIRECTORY_SEGMENT);
  return {
    path:
      earliest.filePath && segmentAt !== undefined && segmentAt >= 0
        ? earliest.filePath.slice(segmentAt + 1)
        : null,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** What a record's capture could and couldn't see, for the coverage note. */
export function toWorkingWithAiCoverage({
  disclosureVersion,
  sources,
  spans,
  captureConfigChange,
}: ToWorkingWithAiCoverageInput): WorkingWithAiCoverage {
  const hasSource = (wanted: CaptureSource) =>
    sources.some(({ source }) => source === wanted);
  return {
    captureConfigChange,
    midSessionSettingsChange: toMidSessionSettingsChange(spans),
    snapshotsUnavailable:
      resolveDisclosureVersion(disclosureVersion) >=
        HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION &&
      hasSource(CaptureSource.AgentHooks) &&
      !hasSource(CaptureSource.WorkingTreeSnapshot),
  };
}
