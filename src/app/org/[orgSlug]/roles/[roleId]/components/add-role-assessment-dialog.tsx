"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { addWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentSettingsFields } from "@/app/org/[orgSlug]/components/assessment-settings-fields";
import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { StatusTone } from "@/lib/enums/status";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { AlertBanner } from "@/shared-components/alert-banner";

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
  const [settings, setSettings] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (nextIsOpen) return;
    setSettings(toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS));
    setErrorMessage(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await addWorkspaceRoleAssessment({
        organizationId,
        roleId,
        title: ROLE_ASSESSMENT_UNTITLED_TITLE,
        settings: toRoleAssessmentSettings(settings),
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

      <DialogContent className="sm:max-w-xl">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Add an assessment</DialogTitle>
            <DialogDescription>
              Every attempt is sent with these. Changing them later leaves attempts already
              sent as they were.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] overflow-y-auto pr-1">
            <AssessmentSettingsFields value={settings} isBusy={isBusy} onChange={setSettings} />
          </div>

          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}

          <DialogFooter>
            <Button type="submit" disabled={isBusy} className="cursor-pointer">
              {isBusy ? "Creating…" : "Create and write it"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
