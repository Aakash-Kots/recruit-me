"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { addWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentSetupDialogContent } from "@/app/org/[orgSlug]/components/assessment-setup-dialog-content";
import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Dialog, DialogTrigger } from "@/shadcn-components/dialog";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentDialogProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  /** The element that opens the dialog. */
  trigger: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Writing the assessment itself stays on its editor page: a new one is created
// as an untitled draft with its settings, and handed to the editor.
/** Adds a draft assessment to a role with how the role gives it out, then opens its editor. */
export function AddRoleAssessmentDialog({
  organizationId,
  orgSlug,
  roleId,
  trigger,
}: AddRoleAssessmentDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState(AssessmentSetupStep.Format);
  const [draft, setDraft] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (nextIsOpen) return;
    setStep(AssessmentSetupStep.Format);
    setDraft(toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS));
    setErrorMessage(null);
  }

  async function handleSubmit(settings: RoleAssessmentSettings) {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await addWorkspaceRoleAssessment({
        organizationId,
        roleId,
        title: ROLE_ASSESSMENT_UNTITLED_TITLE,
        settings,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      handleOpenChange(false);
      router.push(
        buildOrgRoleAssessmentRoute({ slug: orgSlug, roleId, roleAssessmentId: result.data.id }),
      );
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <AssessmentSetupDialogContent
        step={step}
        draft={draft}
        savedFormat={null}
        title="Add an assessment"
        timingDescription="Every attempt is sent with these. You can change them later."
        errorMessage={errorMessage}
        saveAction={
          <PrimaryCtaButton type="submit" disabled={isBusy} className="cursor-pointer">
            {isBusy ? "Creating…" : "Create and write it"}
          </PrimaryCtaButton>
        }
        canSaveEarly={false}
        onStepChange={setStep}
        onDraftChange={setDraft}
        onSave={handleSubmit}
      />
    </Dialog>
  );
}
