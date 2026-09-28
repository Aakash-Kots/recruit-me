"use client";

import { useState } from "react";
import { updateWorkspaceRole } from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ROLE_DESCRIPTION_MAX_CHARACTERS,
  ROLE_NAME_MAX_CHARACTERS,
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { RoleStatus } from "@/lib/enums/roles";
import type { RoleSummary } from "@/lib/types/roles";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";
import { Textarea } from "@/shadcn-components/textarea";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { RoleCategoryPicker } from "@/shared-components/role-category-picker";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
} from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleDetailsFormProps = {
  organizationId: string;
  role: RoleSummary;
};

type StatusFieldProps = {
  savedStatus: RoleStatus;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label shows the saved status, so it only changes once Save is pressed.
function StatusField({ savedStatus, isOpen, onOpenChange }: StatusFieldProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <Label htmlFor="role-open">Open</Label>
          <StatusLabel
            tone={ROLE_STATUS_TONES[savedStatus]}
            label={ROLE_STATUS_LABELS[savedStatus]}
          />
        </div>
        <span className="text-muted-foreground text-sm">
          Closing it stops new people being shortlisted; everyone already in it
          stays.
        </span>
      </div>
      <Switch
        id="role-open"
        checked={isOpen}
        className="cursor-pointer"
        onCheckedChange={onOpenChange}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Renames the role, picks its avatar, and decides whether anybody new can be added to it. */
export function RoleDetailsForm({
  organizationId,
  role,
}: RoleDetailsFormProps) {
  const { state: savedRole, commit, isPending } = useOptimisticAction(role);
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? "");
  const [category, setCategory] = useState(role.category);
  const [isOpen, setIsOpen] = useState(
    role.status === RoleStatus.Open,
  );

  // A refused save leaves the typed values in the fields, ready to retry.
  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const details = {
      name,
      description: description.trim() === "" ? null : description,
      status: isOpen ? RoleStatus.Open : RoleStatus.Closed,
      category,
    };
    commit({
      apply: (current) => ({ ...current, ...details }),
      action: () =>
        updateWorkspaceRole({ organizationId, roleId: role.id, ...details }),
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Details" />

        <div className="flex max-w-2xl flex-col gap-4 p-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-name">Name</Label>
            <Input
              id="role-name"
              value={name}
              maxLength={ROLE_NAME_MAX_CHARACTERS}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Avatar</Label>
            <RoleCategoryPicker value={category} onValueChange={setCategory} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-description">Description</Label>
            <Textarea
              id="role-description"
              value={description}
              maxLength={ROLE_DESCRIPTION_MAX_CHARACTERS}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <StatusField
            savedStatus={savedRole.status}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
          />
        </div>

        <ListBoxFooter>
          <PrimaryCtaButton
            type="submit"
            className="cursor-pointer"
            disabled={name.trim() === ""}
          >
            {isPending ? "Saving…" : "Save details"}
          </PrimaryCtaButton>
        </ListBoxFooter>
      </ListBox>
    </form>
  );
}
