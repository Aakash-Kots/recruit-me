"use client";

import { Eye } from "@phosphor-icons/react";
import { BriefPreview } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/brief-preview";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefPreviewDialogProps = {
  workspaceName: string;
  title: string;
  body: string;
  stackTags: readonly string[];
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
        <Button type="button" variant="outline" className="cursor-pointer">
          <Eye aria-hidden />
          Preview
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Candidate preview</DialogTitle>
          <DialogDescription>The assessment as a candidate reads it.</DialogDescription>
        </DialogHeader>
        <BriefPreview {...props} />
      </DialogContent>
    </Dialog>
  );
}
