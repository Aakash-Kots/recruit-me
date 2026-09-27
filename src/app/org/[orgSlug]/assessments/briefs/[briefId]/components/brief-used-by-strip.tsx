"use client";

import { GearSix, Plus, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentSettingsFields } from "@/app/org/[orgSlug]/components/assessment-settings-fields";
import { RoleAssessmentSettingsDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-settings-dialog";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import type { BriefRoleAssessment, RoleName } from "@/lib/types/roles";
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
import { Label } from "@/shadcn-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { AlertBanner } from "@/shared-components/alert-banner";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefUsedByStripProps = {
  organizationId: string;
  briefId: string;
  briefRoles: readonly BriefRoleAssessment[];
  /** Roles not giving this brief out yet. */
  availableRoles: readonly RoleName[];
};

type AddToRoleDialogProps = {
  organizationId: string;
  briefId: string;
  availableRoles: readonly RoleName[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Puts the brief on another role with how that role gives it out. */
function AddToRoleDialog({ organizationId, briefId, availableRoles }: AddToRoleDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [settings, setSettings] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (!nextIsOpen) return;
    setRoleId(null);
    setSettings(toRoleAssessmentSettingsDraft(ROLE_ASSESSMENT_DEFAULT_SETTINGS));
    setErrorMessage(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (roleId === null) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await addWorkspaceRoleAssessment({
        organizationId,
        roleId,
        briefId,
        settings: toRoleAssessmentSettings(settings),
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
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={availableRoles.length === 0}
          className="text-muted-foreground cursor-pointer rounded-full"
        >
          <Plus aria-hidden />
          Add to role
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Add to a role</DialogTitle>
            <DialogDescription>
              The role sends this brief with these settings. A draft can go on a role
              now and be sent once it is published.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="brief-add-role">Role</Label>
            <Select value={roleId ?? ""} disabled={isBusy} onValueChange={setRoleId}>
              <SelectTrigger id="brief-add-role" className="w-full cursor-pointer">
                <SelectValue placeholder="Choose a role" />
              </SelectTrigger>
              <SelectContent>
                {availableRoles.map((role) => (
                  <SelectItem key={role.roleId} value={role.roleId} className="cursor-pointer">
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="max-h-[50vh] overflow-y-auto pr-1">
            <AssessmentSettingsFields value={settings} isBusy={isBusy} onChange={setSettings} />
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
            <Button
              type="submit"
              disabled={isBusy || roleId === null}
              className="cursor-pointer"
            >
              {isBusy ? "Adding…" : "Add to role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The roles giving this brief out, each with its settings, and a way onto another. */
export function BriefUsedByStrip({
  organizationId,
  briefId,
  briefRoles,
  availableRoles,
}: BriefUsedByStripProps) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Used by</span>
      <div className="flex flex-wrap items-center gap-2">
        {briefRoles.length === 0 ? (
          <span className="text-muted-foreground text-xs">
            No role sends this brief yet.
          </span>
        ) : null}
        {briefRoles.map(({ roleName, roleAssessment }) => (
          <RoleAssessmentSettingsDialog
            key={roleAssessment.id}
            organizationId={organizationId}
            roleAssessment={roleAssessment}
            trigger={
              <button
                type="button"
                aria-label={`${roleName} settings`}
                className="border-border hover:bg-accent/40 flex cursor-pointer items-center gap-2 rounded-full border py-1 pr-2 pl-3 text-xs transition-colors"
              >
                <span className="font-medium">{roleName}</span>
                <span className="text-muted-foreground font-mono">
                  {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
                </span>
                <GearSix aria-hidden className="text-muted-foreground size-3.5" />
              </button>
            }
          />
        ))}
        <AddToRoleDialog
          organizationId={organizationId}
          briefId={briefId}
          availableRoles={availableRoles}
        />
      </div>
    </div>
  );
}
