import { HARNESS_COMMITTED_SETTINGS_PATH } from "@/lib/constants/harness";
import { AssessmentProvisioningError } from "@/lib/errors/assessments";
import {
  claudeSettingsFileSchema,
  type ClaudeSettingsFile,
} from "@/lib/schemas";
import type { ClaudeCaptureSettings } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MergeHarnessSettingsInput = {
  /** The raw text of the settings file the template repository already carries. */
  templateText: string;
  capture: ClaudeCaptureSettings;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A template that fails to parse is a brief-author mistake no retry fixes, so it
// surfaces as a provisioning error naming the file rather than a SyntaxError.
function parseTemplateSettings(templateText: string): ClaudeSettingsFile {
  const invalid = new AssessmentProvisioningError(
    `The template's ${HARNESS_COMMITTED_SETTINGS_PATH} is not a Claude Code settings object`,
  );
  try {
    const parsed = claudeSettingsFileSchema.safeParse(JSON.parse(templateText));
    if (!parsed.success) throw invalid;
    return parsed.data;
  } catch {
    throw invalid;
  }
}

// /////////////////////////////////////////////
/* Merge */
// /////////////////////////////////////////////

// Our matcher groups are appended after the template's, never replacing them, so a
// template's own hooks keep running. A template that switches hooks off is refused:
// committing capture over it would either be silently dead or override its intent.
/** Merge the capture hooks into a template's existing Claude settings file. */
export function mergeHarnessSettings({
  templateText,
  capture,
}: MergeHarnessSettingsInput): ClaudeSettingsFile {
  const template = parseTemplateSettings(templateText);
  if (
    template.disableAllHooks === true ||
    template.allowManagedHooksOnly === true
  ) {
    throw new AssessmentProvisioningError(
      `The template's ${HARNESS_COMMITTED_SETTINGS_PATH} turns hooks off, so capture cannot be committed; remove disableAllHooks and allowManagedHooksOnly from it`,
    );
  }

  const templateHooks = template.hooks ?? {};
  const captureHooks = Object.fromEntries(
    Object.entries(capture.hooks).map(([event, groups]) => [
      event,
      [...(templateHooks[event] ?? []), ...(groups ?? [])],
    ]),
  );
  const allowedHttpHookUrls = [
    ...new Set([
      ...(template.allowedHttpHookUrls ?? []),
      ...(capture.allowedHttpHookUrls ?? []),
    ]),
  ];

  return {
    ...template,
    ...capture,
    hooks: { ...templateHooks, ...captureHooks },
    ...(allowedHttpHookUrls.length > 0 && { allowedHttpHookUrls }),
  };
}
