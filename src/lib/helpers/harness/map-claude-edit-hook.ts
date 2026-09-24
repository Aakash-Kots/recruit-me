import {
  applyPatch,
  FILE_HEADERS_ONLY,
  formatPatch,
  structuredPatch,
  type StructuredPatch,
} from "diff";
import {
  HARNESS_CODE_EDIT_NAMESPACE,
  HARNESS_CODE_EDIT_PATCH_MAX_CHARS,
  HARNESS_EVENT_LABEL_MAX_CHARS,
} from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeEditToolName,
  ClaudeHookEventName,
  ClaudeWriteResultType,
  CodeEditOrigin,
  CodeEditStatus,
} from "@/lib/enums/harness";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { toUuidV5 } from "@/lib/helpers/common/to-uuid-v5";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { toCwdRelativePath } from "@/lib/helpers/harness/to-cwd-relative-path";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import {
  claudeEditToolInputSchema,
  claudeFileEditToolResponseSchema,
  claudeNotebookEditToolInputSchema,
  claudeNotebookEditToolResponseSchema,
  claudeWriteToolInputSchema,
  type ClaudeHookEvent,
} from "@/lib/schemas";
import type { CodeEditUpsert } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MapClaudeEditHookInput = {
  event: ClaudeHookEvent;
  receivedAt: Date;
  /** The disclosure the candidate accepted; the ledger is only disclosed from V6. */
  disclosureVersion: AssessmentDisclosureVersion;
};

type ToEditToolCallInput = {
  toolName: string;
  toolInput: unknown;
};

type EditToolCall = {
  toolName: ClaudeEditToolName;
  toolInput: unknown;
  /** The absolute path the tool targets, read from the tool-specific input field. */
  absolutePath: string | null;
};

type ToDiffInput = {
  path: string;
  before: string;
  after: string;
  isCreate: boolean;
};

type ToProposedDiffInput = {
  call: EditToolCall;
  path: string;
};

type ToResolvedEditInput = {
  call: EditToolCall;
  path: string;
  toolResponse: unknown;
};

// The file as Claude Code reported it after the tool ran: the exact diff, the
// content hashes when the full text was on hand, and whether the candidate edited it.
type ResolvedEdit = {
  diff: StructuredPatch;
  beforeSha256: string | null;
  afterSha256: string | null;
  userModified: boolean;
};

type StoredPatch = {
  patch: string;
  truncated: boolean;
};

type LineCounts = {
  linesAdded: number;
  linesRemoved: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Claude Code's own hunks carry three lines of context, so a diff computed here
// matches the ones it reports.
const DIFF_CONTEXT_LINES = 3;

// A whole-file notebook rewrite can make Myers diff quadratic; past this the
// edit falls back to the proposal rather than stall the hook's transaction.
const DIFF_TIMEOUT_MS = 250;

const EDIT_TOOL_NAMES: readonly string[] = Object.values(ClaudeEditToolName);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A hand-edited matcher can send any tool, so only a file-editing one is kept;
// NotebookEdit names its target differently from Edit and Write.
function toEditToolCall({
  toolName,
  toolInput,
}: ToEditToolCallInput): EditToolCall | null {
  if (!EDIT_TOOL_NAMES.includes(toolName)) return null;
  const editToolName = toolName as ClaudeEditToolName;
  return {
    toolName: editToolName,
    toolInput,
    absolutePath: readStringField(
      toolInput,
      editToolName === ClaudeEditToolName.NotebookEdit
        ? "notebook_path"
        : "file_path",
    ),
  };
}

// A snippet with no trailing newline would diff as "\ No newline at end of file",
// which describes the snippet, not the file.
function toSnippet(text: string): string {
  return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

function toDiff({ path, before, after, isCreate }: ToDiffInput): StructuredPatch | undefined {
  return structuredPatch(
    isCreate ? "/dev/null" : `a/${path}`,
    `b/${path}`,
    before,
    after,
    undefined,
    undefined,
    { context: DIFF_CONTEXT_LINES, timeout: DIFF_TIMEOUT_MS },
  );
}

// What the agent asked for, from the tool input alone: the only diff a proposal
// has, and the fallback when a result lacks the before/after Claude Code reports.
function toProposedDiff({ call, path }: ToProposedDiffInput): StructuredPatch | null {
  switch (call.toolName) {
    case ClaudeEditToolName.Edit: {
      const input = claudeEditToolInputSchema.safeParse(call.toolInput);
      if (!input.success) return null;
      return (
        toDiff({
          path,
          before: toSnippet(input.data.old_string),
          after: toSnippet(input.data.new_string),
          isCreate: false,
        }) ?? null
      );
    }
    case ClaudeEditToolName.Write: {
      const input = claudeWriteToolInputSchema.safeParse(call.toolInput);
      if (!input.success) return null;
      return (
        toDiff({ path, before: "", after: input.data.content, isCreate: false }) ??
        null
      );
    }
    case ClaudeEditToolName.NotebookEdit: {
      const input = claudeNotebookEditToolInputSchema.safeParse(call.toolInput);
      if (!input.success) return null;
      return (
        toDiff({
          path,
          before: "",
          after: toSnippet(input.data.new_source),
          isCreate: false,
        }) ?? null
      );
    }
  }
}

// Claude Code reports the file's prior text and its own hunks, so the stored diff
// is exactly what changed on disk, including any candidate modification.
async function toResolvedEdit({
  call,
  path,
  toolResponse,
}: ToResolvedEditInput): Promise<ResolvedEdit | null> {
  if (call.toolName === ClaudeEditToolName.NotebookEdit) {
    const response = claudeNotebookEditToolResponseSchema.safeParse(toolResponse);
    if (!response.success) return null;
    const diff = toDiff({
      path,
      before: response.data.original_file,
      after: response.data.updated_file,
      isCreate: false,
    });
    if (!diff) return null;
    return {
      diff,
      beforeSha256: await toSha256Hex(response.data.original_file),
      afterSha256: await toSha256Hex(response.data.updated_file),
      userModified: false,
    };
  }

  const response = claudeFileEditToolResponseSchema.safeParse(toolResponse);
  if (!response.success) return null;
  const { originalFile, structuredPatch: hunks, userModified, type, content } =
    response.data;
  const reported: StructuredPatch = {
    oldFileName: `a/${path}`,
    newFileName: `b/${path}`,
    oldHeader: undefined,
    newHeader: undefined,
    hunks,
  };
  const beforeSha256 =
    originalFile === null ? null : await toSha256Hex(originalFile);

  if (call.toolName === ClaudeEditToolName.Write) {
    const writeInput = claudeWriteToolInputSchema.safeParse(call.toolInput);
    const written = content ?? (writeInput.success ? writeInput.data.content : null);
    // A create reports no hunks, so its diff is computed against an empty file.
    const createDiff =
      type === ClaudeWriteResultType.Create && written !== null
        ? toDiff({ path, before: "", after: written, isCreate: true })
        : undefined;
    return {
      diff: createDiff ?? reported,
      beforeSha256,
      afterSha256: written === null ? null : await toSha256Hex(written),
      userModified: userModified ?? false,
    };
  }

  // An Edit reports no after-text, so it is rebuilt by replaying the hunks.
  const after = originalFile === null ? false : applyPatch(originalFile, reported);
  return {
    diff: reported,
    beforeSha256,
    afterSha256: after === false ? null : await toSha256Hex(after),
    userModified: userModified ?? false,
  };
}

function toLineCounts(diff: StructuredPatch | null): LineCounts {
  const lines = diff?.hunks.flatMap((hunk) => hunk.lines) ?? [];
  return {
    linesAdded: lines.filter((line) => line.startsWith("+")).length,
    linesRemoved: lines.filter((line) => line.startsWith("-")).length,
  };
}

// Redacted before the cap so a secret is never split past the redaction pattern,
// and cut at a line boundary so the stored prefix is still a readable diff.
function toStoredPatch(diff: StructuredPatch | null): StoredPatch {
  if (!diff || diff.hunks.length === 0) return { patch: "", truncated: false };
  const redacted = redactSecrets(formatPatch(diff, FILE_HEADERS_ONLY));
  if (redacted.length <= HARNESS_CODE_EDIT_PATCH_MAX_CHARS) {
    return { patch: redacted, truncated: false };
  }
  const lastNewline = redacted.lastIndexOf("\n", HARNESS_CODE_EDIT_PATCH_MAX_CHARS - 1);
  const end = lastNewline === -1 ? HARNESS_CODE_EDIT_PATCH_MAX_CHARS : lastNewline + 1;
  return { patch: redacted.slice(0, end).toWellFormed(), truncated: true };
}

// /////////////////////////////////////////////
/* Mapper */
// /////////////////////////////////////////////

// Pure and keyed off the tool use, so a PreToolUse and its PostToolUse, in either
// order, and any redelivery of either, all resolve to the same ledger row.
/** Map an edit tool's PreToolUse, PostToolUse or PostToolUseFailure to one edit-ledger upsert. */
export async function mapClaudeEditHook({
  event,
  receivedAt,
  disclosureVersion,
}: MapClaudeEditHookInput): Promise<CodeEditUpsert | null> {
  if (disclosureVersion < AssessmentDisclosureVersion.V6) return null;
  if (
    event.hook_event_name !== ClaudeHookEventName.PreToolUse &&
    event.hook_event_name !== ClaudeHookEventName.PostToolUse &&
    event.hook_event_name !== ClaudeHookEventName.PostToolUseFailure
  ) {
    return null;
  }
  const call = toEditToolCall({
    toolName: event.tool_name,
    toolInput: event.tool_input,
  });
  if (!call || !event.tool_use_id) return null;
  const path = toCwdRelativePath({ absolutePath: call.absolutePath, cwd: event.cwd });
  if (path === null) return null;

  const proposed = toProposedDiff({ call, path });
  const resolved =
    event.hook_event_name === ClaudeHookEventName.PostToolUse
      ? await toResolvedEdit({
          call,
          path,
          toolResponse: event.tool_response ?? event.tool_output,
        })
      : null;
  const status =
    event.hook_event_name === ClaudeHookEventName.PreToolUse
      ? CodeEditStatus.Proposed
      : event.hook_event_name === ClaudeHookEventName.PostToolUseFailure
        ? CodeEditStatus.Failed
        : resolved?.userModified
          ? CodeEditStatus.Modified
          : CodeEditStatus.Applied;
  const diff = resolved?.diff ?? proposed;
  const stored = toStoredPatch(diff);
  // A credential file keeps the fact and size of the edit but never its text.
  const isSensitive = isSensitiveFilePath(path);

  return {
    clientEditId: await toUuidV5({
      namespace: HARNESS_CODE_EDIT_NAMESPACE,
      name: `${event.session_id}|${event.tool_use_id}`,
    }),
    origin: CodeEditOrigin.AgentTool,
    status,
    toolUseId: event.tool_use_id.slice(0, HARNESS_EVENT_LABEL_MAX_CHARS),
    promptId: event.prompt_id?.slice(0, HARNESS_EVENT_LABEL_MAX_CHARS) ?? null,
    toolName: call.toolName,
    path,
    proposedAt: status === CodeEditStatus.Proposed ? receivedAt : null,
    resolvedAt: status === CodeEditStatus.Proposed ? null : receivedAt,
    beforeSha256: isSensitive ? null : (resolved?.beforeSha256 ?? null),
    afterSha256: isSensitive ? null : (resolved?.afterSha256 ?? null),
    patch: isSensitive ? "" : stored.patch,
    proposedPatch:
      status === CodeEditStatus.Modified && !isSensitive
        ? toStoredPatch(proposed).patch
        : null,
    patchTruncated: isSensitive ? false : stored.truncated,
    ...toLineCounts(diff),
  };
}
