"use client";

import { type ReactNode, useState } from "react";
import { updateWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentSetupDialogContent } from "@/app/org/[orgSlug]/components/assessment-setup-dialog-content";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { Dialog, DialogTrigger } from "@/shadcn-components/dialog";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentSettingsDialogProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
  /** The element that opens the dialog. */
  trigger: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Opening seeds the draft from the saved settings and lands on timing, the
// format being already chosen; Save works from any step. Saving closes at once,
// and a refused save reopens with the draft still in it.
/** Edits how a role gives out one of its assessments; attempts already sent keep theirs. */
export function RoleAssessmentSettingsDialog({
  organizationId,
  roleAssessment,
  trigger,
}: RoleAssessmentSettingsDialogProps) {
  const { state: settings, commit } = useOptimisticAction(roleAssessment.settings);
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState(AssessmentSetupStep.Timing);
  const [draft, setDraft] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(settings),
  );

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (!nextIsOpen) return;
    setStep(AssessmentSetupStep.Timing);
    setDraft(toRoleAssessmentSettingsDraft(settings));
  }

  function handleSubmit(nextSettings: RoleAssessmentSettings) {
    setIsOpen(false);
    commit({
      apply: () => nextSettings,
      action: () =>
        updateWorkspaceRoleAssessment({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          settings: nextSettings,
        }),
      onError: () => setIsOpen(true),
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <AssessmentSetupDialogContent
        step={step}
        draft={draft}
        savedFormat={settings.format}
        title={roleAssessment.title}
        timingDescription="Attempts already sent keep the settings they went out with."
        errorMessage={null}
        saveAction={
          <PrimaryCtaButton type="submit" className="cursor-pointer">
            Save settings
          </PrimaryCtaButton>
        }
        canSaveEarly
        onStepChange={setStep}
        onDraftChange={setDraft}
        onSave={handleSubmit}
      />
    </Dialog>
  );
}
