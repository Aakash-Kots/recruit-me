"use client";

import { Info } from "@phosphor-icons/react";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { listAssessmentSettingRows } from "@/lib/helpers/assessments/list-assessment-setting-rows";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
} from "@/lib/types/roles";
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

type RoleAssessmentInfoDialogProps = {
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** An info button opening the assessment's settings and how far its candidates have got, read-only. */
export function RoleAssessmentInfoDialog({
  roleAssessment,
  progress,
}: RoleAssessmentInfoDialogProps) {
  const rows = [
    ...listAssessmentSettingRows(roleAssessment.settings),
    {
      label: "Candidates",
      value: `${progress.sentCount} sent · ${progress.openCount} open · ${progress.submittedCount} submitted`,
    },
  ];

  return (
    <Dialog>
      <DialogTrigger asChild>
        <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Details">
          <Info aria-hidden />
        </GlassIconButton>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{roleAssessment.title}</DialogTitle>
          <DialogDescription>How this role gives the assessment out.</DialogDescription>
        </DialogHeader>
        <dl className="divide-border flex flex-col divide-y text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-6 py-2.5">
              <dt className="text-muted-foreground shrink-0">{row.label}</dt>
              <dd className="text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
