"use client";

import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefPreviewProps = {
  workspaceName: string;
  title: string;
  body: string;
  stackTags: readonly string[];
  /** How the role gives the assessment out, which sets the time budget a candidate reads. */
  settings: RoleAssessmentSettings;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The text on screen, not the last save, so the author reads exactly what a
// candidate would if they published now.
/** The assessment as a candidate reads it, under the role's time budget. */
export function BriefPreview({
  workspaceName,
  title,
  body,
  stackTags,
  settings,
}: BriefPreviewProps) {
  return (
    <article className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-muted-foreground text-xs">{workspaceName}</span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {title.trim() === "" ? "Untitled" : title}
        </h2>
        <p className="text-muted-foreground font-mono text-xs">
          {describeAssessmentSettings(settings).join(" · ")}
        </p>
        {stackTags.length === 0 ? null : (
          <div className="flex flex-wrap gap-1.5">
            {stackTags.map((tag) => (
              <StatusLabel key={tag} tone={StatusTone.Gray} label={tag} />
            ))}
          </div>
        )}
      </div>

      <div className="border-border border-t pt-4">
        {body.trim() === "" ? (
          <p className="text-muted-foreground text-sm">Nothing written yet.</p>
        ) : (
          <MarkdownContent content={body} />
        )}
      </div>

      <p className="text-muted-foreground border-border border-t pt-4 text-sm text-pretty">
        Using AI tools is expected. How you work with them counts, so be ready to
        explain the choices behind what you submit.
      </p>
    </article>
  );
}
