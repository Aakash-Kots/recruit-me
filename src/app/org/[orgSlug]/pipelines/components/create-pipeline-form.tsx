"use client";

import { Plus, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { createWorkspacePipeline } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  PIPELINE_DESCRIPTION_MAX_CHARACTERS,
  PIPELINE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/pipelines";
import type { PipelineRole } from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import { guessPipelineRole } from "@/lib/helpers/pipelines/guess-pipeline-role";
import { buildOrgPipelineRoute } from "@/lib/helpers/routes/build-org-route";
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
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PipelineRolePicker } from "@/shared-components/pipeline-role-picker";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatePipelineFormProps = {
  organizationId: string;
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Field ids come from useId so a page can render this more than once, as the
// pipelines list does in its header and its empty state.
/** Names a pipeline and opens its board once the stages exist. */
export function CreatePipelineForm({
  organizationId,
  orgSlug,
}: CreatePipelineFormProps) {
  const router = useRouter();
  const fieldId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  // Null until an avatar is clicked, so the guess keeps following the name as
  // it is typed and stops only once somebody has chosen for themselves.
  const [pickedRole, setPickedRole] = useState<PipelineRole | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nameId = `${fieldId}-name`;
  const descriptionId = `${fieldId}-description`;
  const role = pickedRole ?? guessPipelineRole(name);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (!nextIsOpen) setPickedRole(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await createWorkspacePipeline({
        organizationId,
        name,
        description: description.trim() === "" ? null : description,
        role,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      handleOpenChange(false);
      router.push(
        buildOrgPipelineRoute({ slug: orgSlug, pipelineId: result.data.id }),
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
        <Button type="button" className="cursor-pointer">
          <Plus aria-hidden />
          New pipeline
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New pipeline</DialogTitle>
            <DialogDescription>
              One pipeline per role. It starts with a standard set of stages you
              can rename later.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={nameId}>Name</Label>
            <Input
              id={nameId}
              value={name}
              maxLength={PIPELINE_NAME_MAX_CHARACTERS}
              placeholder="Senior backend engineer"
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Avatar</Label>
            <PipelineRolePicker value={role} onValueChange={setPickedRole} />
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
              maxLength={PIPELINE_DESCRIPTION_MAX_CHARACTERS}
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
            <Button
              type="submit"
              className="cursor-pointer"
              disabled={isSubmitting || name.trim() === ""}
            >
              {isSubmitting ? "Creating…" : "Create pipeline"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
