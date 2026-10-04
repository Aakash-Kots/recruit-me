import { applyPatch, type StructuredPatch } from "diff";
import { CaptureBodyField, CodeChangeStatus } from "@/lib/enums/capture";
import {
  ClaudeEditToolName,
  ClaudeHookEventName,
  ClaudeWriteResultType,
} from "@/lib/enums/harness";
import { readEventBody } from "@/lib/helpers/capture-projector/read-event-body";
import { toContentDiff } from "@/lib/helpers/capture-projector/to-content-diff";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { toCwdRelativePath } from "@/lib/helpers/harness/to-cwd-relative-path";
import { toStoredCodeEditPatch } from "@/lib/helpers/harness/to-stored-code-edit-patch";
import {
  type CaptureJson,
  captureJsonSchema,
  claudeEditToolInputSchema,
  claudeFileEditToolResponseSchema,
  claudeNotebookEditToolInputSchema,
  claudeNotebookEditToolResponseSchema,
  claudeWriteToolInputSchema,
} from "@/lib/schemas";
import type {
  CaptureBodyContents,
  ObservedEditChange,
  ProjectedHookEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToEditChangeInput = {
  event: ProjectedHookEvent;
  bodies: CaptureBodyContents;
};

type ToDiffInput = {
  path: string;
  before: string;
  after: string;
  isCreate: boolean;
};

type ToProposedDiffInput = {
  toolName: ClaudeEditToolName;
  toolInput: CaptureJson;
  path: string;
};

type ToResolvedEditInput = {
  toolName: ClaudeEditToolName;
  toolInput: CaptureJson;
  toolResponse: CaptureJson | undefined;
  /** The file's text before the tool ran, from its own body. */
  originalFile: string | null;
  path: string;
};

// The file as Claude Code reported it after the tool ran: the exact diff,
// whether the candidate edited it, and the whole file either side when known.
type ResolvedEdit = {
  diff: StructuredPatch;
  userModified: boolean;
  beforeContent: string | null;
  afterContent: string | null;
};

type LineCounts = {
  linesAdded: number;
  linesRemoved: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A snippet with no trailing newline would diff as "\ No newline at end of file",
// which describes the snippet, not the file.
function toSnippet(text: string): string {
  return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

function toDiff({
  path,
  before,
  after,
  isCreate,
}: ToDiffInput): StructuredPatch | null {
  return toContentDiff({
    oldFileName: isCreate ? "/dev/null" : `a/${path}`,
    newFileName: `b/${path}`,
    before,
    after,
  });
}

function toJsonBody(body: string | null): CaptureJson | null {
  if (body === null) return null;
  try {
    const parsed = captureJsonSchema.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// What the agent asked for, from the tool input alone: the only diff a proposal
// has, and the fallback when a result lacks the before/after Claude Code reports.
function toProposedDiff({
  toolName,
  toolInput,
  path,
}: ToProposedDiffInput): StructuredPatch | null {
  switch (toolName) {
    case ClaudeEditToolName.Edit: {
      const input = claudeEditToolInputSchema.safeParse(toolInput);
      if (!input.success) return null;
      return toDiff({
        path,
        before: toSnippet(input.data.old_string),
        after: toSnippet(input.data.new_string),
        isCreate: false,
      });
    }
    case ClaudeEditToolName.Write: {
      const input = claudeWriteToolInputSchema.safeParse(toolInput);
      if (!input.success) return null;
      return toDiff({
        path,
        before: "",
        after: input.data.content,
        isCreate: false,
      });
    }
    case ClaudeEditToolName.NotebookEdit: {
      const input = claudeNotebookEditToolInputSchema.safeParse(toolInput);
      if (!input.success) return null;
      return toDiff({
        path,
        before: "",
        after: toSnippet(input.data.new_source),
        isCreate: false,
      });
    }
  }
}

// Claude Code reports the prior text (stored as its own body) and its hunks, so
// the diff is exactly what changed on disk, candidate modifications included.
function toResolvedEdit({
  toolName,
  toolInput,
  toolResponse,
  originalFile,
  path,
}: ToResolvedEditInput): ResolvedEdit | null {
  const fields = typeof toolResponse === "object" ? toolResponse : null;
  if (toolName === ClaudeEditToolName.NotebookEdit) {
    const response = claudeNotebookEditToolResponseSchema.safeParse({
      ...fields,
      original_file: originalFile,
    });
    if (!response.success) return null;
    const { original_file: before, updated_file: after } = response.data;
    const diff = toDiff({ path, before, after, isCreate: false });
    return diff
      ? {
          diff,
          userModified: false,
          beforeContent: before,
          afterContent: after,
        }
      : null;
  }

  const response = claudeFileEditToolResponseSchema.safeParse({
    ...fields,
    originalFile,
  });
  if (!response.success) return null;
  const { structuredPatch: hunks, userModified, type, content } = response.data;
  const reported: StructuredPatch = {
    oldFileName: `a/${path}`,
    newFileName: `b/${path}`,
    oldHeader: undefined,
    newHeader: undefined,
    hunks,
  };
  if (
    toolName !== ClaudeEditToolName.Write ||
    type !== ClaudeWriteResultType.Create
  ) {
    // A Write reports what it wrote; an Edit's result is its hunks on the original.
    const patched =
      originalFile === null ? false : applyPatch(originalFile, reported);
    return {
      diff: reported,
      userModified: userModified ?? false,
      beforeContent: originalFile,
      afterContent: content ?? (patched === false ? null : patched),
    };
  }
  // A create reports no hunks, so its diff is computed against an empty file.
  const writeInput = claudeWriteToolInputSchema.safeParse(toolInput);
  const written =
    content ?? (writeInput.success ? writeInput.data.content : null);
  const createDiff =
    written === null
      ? null
      : toDiff({ path, before: "", after: written, isCreate: true });
  return createDiff
    ? {
        diff: createDiff,
        userModified: userModified ?? false,
        beforeContent: "",
        afterContent: written,
      }
    : null;
}

function toLineCounts(diff: StructuredPatch): LineCounts {
  const lines = diff.hunks.flatMap((hunk) => hunk.lines);
  return {
    linesAdded: lines.filter((line) => line.startsWith("+")).length,
    linesRemoved: lines.filter((line) => line.startsWith("-")).length,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Mirrors map-claude-edit-hook.ts, with a deterministic diff cap in place of a timeout.
/** What an edit tool's PreToolUse, PostToolUse or PostToolUseFailure says about its change. */
export function toEditChange({
  event,
  bodies,
}: ToEditChangeInput): ObservedEditChange | null {
  const { payload } = event;
  if (
    payload.hook_event_name !== ClaudeHookEventName.PreToolUse &&
    payload.hook_event_name !== ClaudeHookEventName.PostToolUse &&
    payload.hook_event_name !== ClaudeHookEventName.PostToolUseFailure
  ) {
    return null;
  }
  const toolName = Object.values(ClaudeEditToolName).find(
    (entry) => entry === payload.tool_name,
  );
  if (!toolName || !payload.tool_use_id) return null;
  // NotebookEdit names its target differently from Edit and Write.
  const path = toCwdRelativePath({
    absolutePath: readStringField(
      payload.tool_input,
      toolName === ClaudeEditToolName.NotebookEdit
        ? "notebook_path"
        : "file_path",
    ),
    cwd: payload.cwd,
  });
  if (path === null) return null;

  const toolInput = toJsonBody(
    readEventBody({ event, field: CaptureBodyField.EditInput, bodies }),
  );
  const resolved =
    payload.hook_event_name === ClaudeHookEventName.PostToolUse &&
    toolInput !== null
      ? toResolvedEdit({
          toolName,
          toolInput,
          toolResponse:
            toJsonBody(
              readEventBody({
                event,
                field: CaptureBodyField.EditResponse,
                bodies,
              }),
            ) ?? undefined,
          originalFile: readEventBody({
            event,
            field: CaptureBodyField.EditOriginalFile,
            bodies,
          }),
          path,
        })
      : null;
  const status =
    payload.hook_event_name === ClaudeHookEventName.PreToolUse
      ? CodeChangeStatus.Proposed
      : payload.hook_event_name === ClaudeHookEventName.PostToolUseFailure
        ? CodeChangeStatus.Failed
        : resolved?.userModified
          ? CodeChangeStatus.Modified
          : CodeChangeStatus.Applied;
  const timing = {
    status,
    path,
    proposedAt: status === CodeChangeStatus.Proposed ? event.occurredAt : null,
    resolvedAt: status === CodeChangeStatus.Proposed ? null : event.occurredAt,
  };
  // A credential file's content never reaches L0; one with no readable input,
  // or a diff past the cap, is content this projection can't know.
  const proposed =
    toolInput === null ? null : toProposedDiff({ toolName, toolInput, path });
  const diff = resolved?.diff ?? proposed;
  if (isSensitiveFilePath(path) || !diff) {
    return {
      ...timing,
      patch: "",
      proposedPatch: null,
      beforeContent: null,
      afterContent: null,
      patchTruncated: !isSensitiveFilePath(path),
      linesAdded: 0,
      linesRemoved: 0,
    };
  }
  const stored = toStoredCodeEditPatch(diff);
  return {
    ...timing,
    patch: stored.patch,
    proposedPatch:
      status === CodeChangeStatus.Modified
        ? toStoredCodeEditPatch(proposed).patch
        : null,
    beforeContent: resolved?.beforeContent ?? null,
    afterContent: resolved?.afterContent ?? null,
    patchTruncated: stored.truncated,
    ...toLineCounts(diff),
  };
}
