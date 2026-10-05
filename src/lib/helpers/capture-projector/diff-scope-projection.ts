import { toCanonicalJson } from "@/lib/helpers/common/to-canonical-json";
import type {
  CaptureRowDiff,
  CaptureRowIdentity,
  ScopeProjection,
  ScopeProjectionDiff,
  StoredScopeProjection,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffScopeProjectionInput = {
  current: StoredScopeProjection;
  next: ScopeProjection;
};

// The stored side is only ever compared serialised, so its id is all it must type.
type DiffCaptureRowsInput<Row extends CaptureRowIdentity> = {
  current: readonly CaptureRowIdentity[];
  next: readonly Row[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The JSON round trip turns Dates into ISO strings and drops undefined fields,
// so a stored row and its freshly projected twin serialise identically.
function toComparableRow(row: CaptureRowIdentity): string {
  return toCanonicalJson(JSON.parse(JSON.stringify(row)));
}

function diffCaptureRows<Row extends CaptureRowIdentity>({
  current,
  next,
}: DiffCaptureRowsInput<Row>): CaptureRowDiff<Row> {
  const currentById = new Map(
    current.map((row) => [row.id, toComparableRow(row)]),
  );
  const nextIds = new Set(next.map(({ id }) => id));
  return {
    inserts: next.filter(({ id }) => !currentById.has(id)),
    updates: next.filter((row) => {
      const stored = currentById.get(row.id);
      return stored !== undefined && stored !== toComparableRow(row);
    }),
    deleteIds: current.flatMap(({ id }) => (nextIds.has(id) ? [] : [id])),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The inserts, updates and deletes that turn a scope's stored rows into its next projection. */
export function diffScopeProjection({
  current,
  next,
}: DiffScopeProjectionInput): ScopeProjectionDiff {
  return {
    sessions: diffCaptureRows({
      current: current.sessions,
      next: next.sessions,
    }),
    turns: diffCaptureRows({ current: current.turns, next: next.turns }),
    spans: diffCaptureRows({ current: current.spans, next: next.spans }),
    codeChanges: diffCaptureRows({
      current: current.codeChanges,
      next: next.codeChanges,
    }),
    commits: diffCaptureRows({ current: current.commits, next: next.commits }),
    mediaCoverage: diffCaptureRows({
      current: current.mediaCoverage,
      next: next.mediaCoverage,
    }),
    humanActions: diffCaptureRows({
      current: current.humanActions,
      next: next.humanActions,
    }),
    annotations: diffCaptureRows({
      current: current.annotations,
      next: next.annotations,
    }),
  };
}
