"use client";

import { useState } from "react";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import type { BriefRoleAssessment } from "@/lib/types/roles";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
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
  /** The roles giving the brief out, each of which sends it with its own time budget. */
  briefRoles: readonly BriefRoleAssessment[];
};

type PreviewRolePickerProps = {
  briefRoles: readonly BriefRoleAssessment[];
  roleAssessmentId: string;
  onChange: (roleAssessmentId: string) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Picks which role's delivery settings the preview is read under. */
function PreviewRolePicker({
  briefRoles,
  roleAssessmentId,
  onChange,
}: PreviewRolePickerProps) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">Preview as</span>
      <Select value={roleAssessmentId} onValueChange={onChange}>
        <SelectTrigger size="sm" className="cursor-pointer" aria-label="Preview as role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {briefRoles.map(({ roleName, roleAssessment }) => (
            <SelectItem
              key={roleAssessment.id}
              value={roleAssessment.id}
              className="cursor-pointer"
            >
              {roleName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The text on screen, not the last save, so the author reads exactly what a
// candidate would if they published now.
/** The brief as a candidate reads it, under one role's time budget. */
export function BriefPreview({
  workspaceName,
  title,
  body,
  stackTags,
  briefRoles,
}: BriefPreviewProps) {
  const [chosenRoleAssessmentId, setChosenRoleAssessmentId] = useState<string | null>(null);
  const chosen =
    briefRoles.find(({ roleAssessment }) => roleAssessment.id === chosenRoleAssessmentId) ??
    briefRoles[0];

  return (
    <article className="flex flex-col gap-4">
      {chosen === undefined ? null : (
        <PreviewRolePicker
          briefRoles={briefRoles}
          roleAssessmentId={chosen.roleAssessment.id}
          onChange={setChosenRoleAssessmentId}
        />
      )}

      <div className="flex flex-col gap-2">
        <span className="text-muted-foreground text-xs">{workspaceName}</span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {title.trim() === "" ? "Untitled" : title}
        </h2>
        {chosen === undefined ? null : (
          <p className="text-muted-foreground font-mono text-xs">
            {describeAssessmentSettings(chosen.roleAssessment.settings).join(" · ")}
          </p>
        )}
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
