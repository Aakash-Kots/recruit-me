"use client";

import { Eye } from "@phosphor-icons/react";
import { BriefPreview } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import type {
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { GlassIconButton } from "@/shared-components/glass-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefPreviewDialogProps = {
  workspaceName: string;
  title: string;
  body: string;
  stackTags: readonly string[];
  successCriteria: readonly RoleAssessmentSuccessCriterion[];
  settings: RoleAssessmentSettings;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A Preview button that opens the assessment, as a candidate reads it, in a modal. */
export function BriefPreviewDialog(props: BriefPreviewDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <GlassIconButton
          variant={GlassIconButtonVariant.Secondary}
          label="Preview"
        >
          <Eye aria-hidden />
        </GlassIconButton>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Candidate preview</DialogTitle>
          <DialogDescription>
            The assessment as a candidate reads it.
          </DialogDescription>
        </DialogHeader>
        <BriefPreview {...props} />
      </DialogContent>
    </Dialog>
  );
}
