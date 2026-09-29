import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { ToolUseDetail } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// classifyClaudeTool caps every string; this redacts them too, since a tool's
// input can carry a secret the same way a prompt can.
/** Redact every credential-shaped substring of a classified tool call's detail. */
export function redactToolUseDetail(detail: ToolUseDetail): ToolUseDetail {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return {
        ...detail,
        path: redactSecrets(detail.path),
        oldText: redactSecrets(detail.oldText),
        newText: redactSecrets(detail.newText),
      };
    case WorkbenchToolKind.FileWrite:
      return { ...detail, path: redactSecrets(detail.path) };
    case WorkbenchToolKind.FileRead:
      return { ...detail, path: redactSecrets(detail.path) };
    case WorkbenchToolKind.Bash:
      return {
        ...detail,
        command: redactSecrets(detail.command),
        description:
          detail.description === null ? null : redactSecrets(detail.description),
      };
    case WorkbenchToolKind.Search:
      return {
        ...detail,
        pattern: redactSecrets(detail.pattern),
        path: detail.path === null ? null : redactSecrets(detail.path),
      };
    case WorkbenchToolKind.Other:
      return { ...detail, inputJson: redactSecrets(detail.inputJson) };
  }
}
