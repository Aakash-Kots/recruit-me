"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { updateWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentSettingsFields } from "@/app/org/[orgSlug]/components/assessment-settings-fields";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { StatusTone } from "@/lib/enums/status";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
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

type RoleAssessmentSettingsDialogProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
  /** The element that opens the dialog. */
  trigger: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Opening seeds the draft from the saved settings, so a cancelled edit never
// lingers into the next open.
/** Edits how a role gives out one of its assessments; attempts already sent keep theirs. */
export function RoleAssessmentSettingsDialog({
  organizationId,
  roleAssessment,
  trigger,
}: RoleAssessmentSettingsDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(roleAssessment.settings),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (!nextIsOpen) return;
    setDraft(toRoleAssessmentSettingsDraft(roleAssessment.settings));
    setErrorMessage(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await updateWorkspaceRoleAssessment({
        organizationId,
        roleAssessmentId: roleAssessment.id,
        settings: toRoleAssessmentSettings(draft),
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      setIsOpen(false);
      router.refresh();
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
            <DialogTitle>{roleAssessment.brief.title}</DialogTitle>
            <DialogDescription>
              How this role gives it out. Attempts already sent keep the settings
              they went out with.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] overflow-y-auto pr-1">
            <AssessmentSettingsFields value={draft} isBusy={isBusy} onChange={setDraft} />
          </div>

          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={isBusy}
              className="cursor-pointer"
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isBusy} className="cursor-pointer">
              {isBusy ? "Saving…" : "Save settings"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
