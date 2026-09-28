"use client";

import { Plus, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { createWorkspaceRole } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  ROLE_DESCRIPTION_MAX_CHARACTERS,
  ROLE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/roles";
import type { RoleCategory } from "@/lib/enums/roles";
import { StatusTone } from "@/lib/enums/status";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";
import { buildOrgRoleRoute } from "@/lib/helpers/routes/build-org-route";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { RoleCategoryPicker } from "@/shared-components/role-category-picker";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateRoleFormProps = {
  organizationId: string;
  orgSlug: string;
  /** What opens the dialog; a labelled "New role" button when left out. */
  trigger?: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Field ids come from useId so a page can render this more than once, as the
// roles list does in its header and its empty state.
/** Names a role and opens its page once it exists. */
export function CreateRoleForm({
  organizationId,
  orgSlug,
  trigger,
}: CreateRoleFormProps) {
  const router = useRouter();
  const fieldId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  // Null until an avatar is clicked, so the guess keeps following the name as
  // it is typed and stops only once somebody has chosen for themselves.
  const [pickedCategory, setPickedCategory] = useState<RoleCategory | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nameId = `${fieldId}-name`;
  const descriptionId = `${fieldId}-description`;
  const category = pickedCategory ?? guessRoleCategory(name);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (!nextIsOpen) setPickedCategory(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await createWorkspaceRole({
        organizationId,
        name,
        description: description.trim() === "" ? null : description,
        category,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      handleOpenChange(false);
      router.push(
        buildOrgRoleRoute({ slug: orgSlug, roleId: result.data.id }),
      );
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <PrimaryCtaButton type="button" className="cursor-pointer">
            <Plus aria-hidden />
            New role
          </PrimaryCtaButton>
        )}
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New role</DialogTitle>
            <DialogDescription>
              One role per opening. Shortlist candidates into it and assess
              them from its page.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={nameId}>Name</Label>
            <Input
              id={nameId}
              value={name}
              maxLength={ROLE_NAME_MAX_CHARACTERS}
              placeholder="Senior backend engineer"
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Avatar</Label>
            <RoleCategoryPicker value={category} onValueChange={setPickedCategory} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={descriptionId}>
              Description
              <span className="text-muted-foreground font-normal">
                (optional)
              </span>
            </Label>
            <Textarea
              id={descriptionId}
              value={description}
              maxLength={ROLE_DESCRIPTION_MAX_CHARACTERS}
              placeholder="What this role is, so the team shortlists for the same thing."
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}

          <DialogFooter>
            <PrimaryCtaButton
              type="submit"
              className="cursor-pointer"
              disabled={isSubmitting || name.trim() === ""}
            >
              {isSubmitting ? "Creating…" : "Create role"}
            </PrimaryCtaButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
