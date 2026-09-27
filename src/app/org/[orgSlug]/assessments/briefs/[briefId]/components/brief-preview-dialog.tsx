"use client";

import { Eye } from "@phosphor-icons/react";
import { BriefPreview } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-preview";
import type { BriefRoleAssessment } from "@/lib/types/roles";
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
  briefRoles: readonly BriefRoleAssessment[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A Preview button that opens the brief, as a candidate reads it, in a modal. */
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
          <DialogDescription>The brief as a candidate reads it.</DialogDescription>
        </DialogHeader>
        <BriefPreview {...props} />
      </DialogContent>
    </Dialog>
  );
}
