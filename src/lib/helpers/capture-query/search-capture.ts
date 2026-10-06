import {
  CAPTURE_QUERY_SNIPPET_CHARS,
  CAPTURE_SEARCH_FIELD_ORDER,
} from "@/lib/constants/capture";
import { AgentSpanKind, HumanActionKind } from "@/lib/enums/capture";
import {
  CaptureSearchField,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import { listCaptureWindowRows } from "@/lib/helpers/capture-query/list-capture-window-rows";
import { toCaptureWindowRowKey } from "@/lib/helpers/capture-query/to-capture-window-row-key";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import type { CaptureBodyContents } from "@/lib/types/capture";
import type {
  CaptureKeyedWindowRow,
  CaptureSearchHit,
  CaptureSearchResults,
  CaptureView,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchCaptureInput = {
  view: CaptureView;
  /** The turns' prompt, plan and reply bodies; a missing one is skipped. */
  bodies: CaptureBodyContents;
  query: string;
  /** Already clamped by the caller. */
  limit: number;
};

type SearchableText = {
  field: CaptureSearchField;
  text: string | null;
};

type ToSnippetInput = {
  text: string;
  needle: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASH_TOOL_NAME = "Bash";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only a shell call's command is searched: other tools' inputs are paths and
// arguments a recruiter wouldn't phrase a search for.
/** The texts one window row can be found by. */
function toSearchableTexts(
  windowRow: CaptureKeyedWindowRow,
  bodies: CaptureBodyContents,
): SearchableText[] {
  const body = (sha256: string | null) =>
    sha256 === null ? null : (bodies.get(sha256) ?? null);
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
      return [
        {
          field: CaptureSearchField.Prompt,
          text: body(windowRow.row.promptSha256),
        },
        {
          field: CaptureSearchField.Plan,
          text: body(windowRow.row.planSha256),
        },
        {
          field: CaptureSearchField.Reply,
          text: body(windowRow.row.finalReplySha256),
        },
      ];
    case CaptureWindowRowKind.Span: {
      const { toolName, detail } = windowRow.row;
      if (
        toolName !== BASH_TOOL_NAME ||
        detail.kind !== AgentSpanKind.ToolCall
      ) {
        return [];
      }
      const { input } = detail;
      const command =
        typeof input === "object" && input !== null && !Array.isArray(input)
          ? input.command
          : undefined;
      return typeof command === "string"
        ? [{ field: CaptureSearchField.AgentCommand, text: command }]
        : [];
    }
    case CaptureWindowRowKind.HumanAction:
      return windowRow.row.kind === HumanActionKind.TerminalCommand
        ? [
            {
              field: CaptureSearchField.TerminalCommand,
              text: windowRow.row.command,
            },
          ]
        : [];
    case CaptureWindowRowKind.Commit:
      return [
        {
          field: CaptureSearchField.CommitMessage,
          text: windowRow.row.message,
        },
      ];
    case CaptureWindowRowKind.ObservationStep:
      return [
        {
          field: CaptureSearchField.ScreenStep,
          text: windowRow.row.description,
        },
      ];
    case CaptureWindowRowKind.ObservationUnhookedAgent:
      return [
        { field: CaptureSearchField.ScreenAi, text: windowRow.row.description },
      ];
    case CaptureWindowRowKind.ObservationSaidAloud:
      return [
        { field: CaptureSearchField.SaidAloud, text: windowRow.row.quote },
      ];
    case CaptureWindowRowKind.CodeChange:
    case CaptureWindowRowKind.MediaCoverage:
      return [];
  }
}

/** A snippet of text centred on the needle's first match, with `…` where it was cut. */
function toSnippet({ text, needle }: ToSnippetInput): string {
  const matchAt = text.toLowerCase().indexOf(needle);
  const lead = Math.max(
    0,
    Math.floor((CAPTURE_QUERY_SNIPPET_CHARS - needle.length) / 2),
  );
  const end = Math.min(
    text.length,
    Math.max(0, matchAt - lead) + CAPTURE_QUERY_SNIPPET_CHARS,
  );
  const start = Math.max(0, end - CAPTURE_QUERY_SNIPPET_CHARS);
  return escapeTagDelimiters(
    `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`,
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// No cursor: a recruiter narrows the query rather than paging hits.
/** Every text in a view containing a query, case-insensitively, oldest first, up to a limit. */
export function searchCapture({
  view,
  bodies,
  query,
  limit,
}: SearchCaptureInput): CaptureSearchResults {
  const needle = query.trim().replace(/\s+/g, " ").toLowerCase();
  if (needle.length === 0) return { hits: [], truncated: false };

  const matches = listCaptureWindowRows({
    view,
    include: { observations: true },
  })
    .flatMap((windowRow): CaptureSearchHit[] => {
      if (windowRow.kind === CaptureWindowRowKind.NotWatched) return [];
      return toSearchableTexts(windowRow, bodies).flatMap(
        ({ field, text }): CaptureSearchHit[] => {
          const flat = text?.replace(/\s+/g, " ").trim() ?? "";
          return flat.toLowerCase().includes(needle)
            ? [
                {
                  key: toCaptureWindowRowKey(windowRow),
                  field,
                  at: windowRow.startedAt,
                  snippet: toSnippet({ text: flat, needle }),
                },
              ]
            : [];
        },
      );
    })
    .toSorted(
      (left, right) =>
        left.at.getTime() - right.at.getTime() ||
        CAPTURE_SEARCH_FIELD_ORDER[left.field] -
          CAPTURE_SEARCH_FIELD_ORDER[right.field] ||
        (left.key < right.key ? -1 : left.key > right.key ? 1 : 0),
    );

  return { hits: matches.slice(0, limit), truncated: matches.length > limit };
}
