import {
  COPILOT_ENTITY_ARG_KEY,
  COPILOT_TOOL_EFFECT,
} from "@/lib/constants/copilot";
import {
  CopilotEntityKind,
  CopilotMessagePayloadKind,
  CopilotToolEffect,
} from "@/lib/enums/copilot";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import { copilotEntityRefSchema } from "@/lib/schemas";
import type {
  CopilotEntityLinkTarget,
  CopilotMessageView,
  CopilotToolMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToTargetInput = {
  kind: unknown;
  id: unknown;
  /** The nearest role id in scope, which a role assessment's page sits under. */
  roleId: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every read names a record by the same field its tools take it as, so the field
// alone says which kind an id is.
const KIND_BY_ID_FIELD = new Map<string, CopilotEntityKind>(
  Object.values(CopilotEntityKind).map((kind) => [
    COPILOT_ENTITY_ARG_KEY[kind],
    kind,
  ]),
);

const ROLE_ID_FIELD = COPILOT_ENTITY_ARG_KEY[CopilotEntityKind.Role];

// Matches `"roleId":"<id>"` in raw JSON, wherever a truncated result was cut.
const ID_FIELD_PATTERN = new RegExp(
  `"(${[...KIND_BY_ID_FIELD.keys()].join("|")})"\\s*:\\s*"([^"\\\\]+)"`,
  "g",
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether an unknown value is a walkable plain object. */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The link target for a kind and id, or none when either is malformed or a role assessment has no role. */
function toTargets({ kind, id, roleId }: ToTargetInput): CopilotEntityLinkTarget[] {
  const parsed = copilotEntityRefSchema.safeParse({ kind, id });
  if (!parsed.success) return [];
  const { kind: parsedKind, id: parsedId } = parsed.data;
  if (parsedKind !== CopilotEntityKind.RoleAssessment) {
    return [{ kind: parsedKind, id: parsedId, roleId: null }];
  }
  return roleId === null ? [] : [{ kind: parsedKind, id: parsedId, roleId }];
}

// An id is known by its field name or a `{ kind, id }` pair, and a nested row
// inherits its parent's role id, as list_roles nests a role's assessments.
/** Every link target in a parsed tool payload. */
function collectFromValue(
  value: unknown,
  inheritedRoleId: string | null,
): CopilotEntityLinkTarget[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectFromValue(item, inheritedRoleId));
  }
  if (!isJsonObject(value)) return [];

  const ownRoleId = value[ROLE_ID_FIELD];
  const roleId = typeof ownRoleId === "string" ? ownRoleId : inheritedRoleId;
  const fields = Object.entries(value).flatMap(([field, fieldValue]) => {
    const kind = KIND_BY_ID_FIELD.get(field);
    return kind === undefined
      ? collectFromValue(fieldValue, roleId)
      : toTargets({ kind, id: fieldValue, roleId });
  });
  return [...toTargets({ kind: value.kind, id: value.id, roleId }), ...fields];
}

// A result cut at the size cap is no longer JSON, but its id fields up to the cut
// still are; their nesting is lost, so role assessments drop out of that fallback.
/** Every link target in one serialised tool result. */
function collectFromResult(result: string): CopilotEntityLinkTarget[] {
  const parsed = parseJson(result);
  if (parsed !== undefined) return collectFromValue(parsed, null);

  return [...result.matchAll(ID_FIELD_PATTERN)].flatMap(([, field, id]) =>
    toTargets({
      kind: field === undefined ? undefined : KIND_BY_ID_FIELD.get(field),
      id,
      roleId: null,
    }),
  );
}

// A failed call's args may be ids the model guessed, and a proposal's point at
// records it wants to change, so only a read that returned counts.
/** Every link target a settled read's args and result name. */
function collectFromToolRow(
  row: CopilotToolMessageView,
): CopilotEntityLinkTarget[] {
  if (
    row.isError ||
    row.result === null ||
    COPILOT_TOOL_EFFECT[row.name] !== CopilotToolEffect.Read
  ) {
    return [];
  }
  return [...collectFromValue(row.args, null), ...collectFromResult(row.result)];
}

// The server resolved every pinned entity and every read's ids came back from the
// workspace, so these are the only ids an answer's links may point at.
/** Every record a set of thread rows names by id: pinned entities and settled reads. */
function collectFromRows(rows: CopilotMessageView[]): CopilotEntityLinkTarget[] {
  return rows.flatMap((row) => {
    switch (row.kind) {
      case CopilotMessagePayloadKind.User:
        return row.focus.flatMap((entity) =>
          toTargets({ kind: entity.kind, id: entity.id, roleId: null }),
        );
      case CopilotMessagePayloadKind.Tool:
        return collectFromToolRow(row);
      case CopilotMessagePayloadKind.Text:
        return [];
    }
  });
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Returning the same map when nothing is new keeps context consumers still while
// an answer streams, since most frames name no new record.
/** The known link targets plus any new ones the rows name, or the same map when there are none. */
export function addCopilotEntityTargets(
  current: ReadonlyMap<string, CopilotEntityLinkTarget>,
  rows: CopilotMessageView[],
): ReadonlyMap<string, CopilotEntityLinkTarget> {
  const fresh = collectFromRows(rows).filter(
    (target) => !current.has(toCopilotEntityKey(target)),
  );
  if (fresh.length === 0) return current;
  return new Map([
    ...current,
    ...fresh.map((target) => [toCopilotEntityKey(target), target] as const),
  ]);
}
