"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateWorkspacePipeline } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  PIPELINE_DESCRIPTION_MAX_CHARACTERS,
  PIPELINE_NAME_MAX_CHARACTERS,
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_TONES,
} from "@/lib/constants/pipelines";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { PipelineStatus } from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";
import { Textarea } from "@/shadcn-components/textarea";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PipelineRolePicker } from "@/shared-components/pipeline-role-picker";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
} from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineDetailsFormProps = {
  organizationId: string;
  pipeline: PipelineSummary;
};

type StatusFieldProps = {
  savedStatus: PipelineStatus;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The label shows the saved status, so it only changes once a save lands.
function StatusField({ savedStatus, isOpen, onOpenChange }: StatusFieldProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <Label htmlFor="pipeline-open">Open</Label>
          <StatusLabel
            tone={PIPELINE_STATUS_TONES[savedStatus]}
            label={PIPELINE_STATUS_LABELS[savedStatus]}
          />
        </div>
        <span className="text-muted-foreground text-sm">
          Closing it stops new people being shortlisted; everyone already in it
          stays.
        </span>
      </div>
      <Switch
        id="pipeline-open"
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

/** Renames the pipeline, picks its avatar, and decides whether anybody new can be added to it. */
export function PipelineDetailsForm({
  organizationId,
  pipeline,
}: PipelineDetailsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(pipeline.name);
  const [description, setDescription] = useState(pipeline.description ?? "");
  const [role, setRole] = useState(pipeline.role);
  const [isOpen, setIsOpen] = useState(
    pipeline.status === PipelineStatus.Open,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await updateWorkspacePipeline({
        organizationId,
        pipelineId: pipeline.id,
        name,
        description: description.trim() === "" ? null : description,
        status: isOpen ? PipelineStatus.Open : PipelineStatus.Closed,
        role,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Details" />

        <div className="flex max-w-2xl flex-col gap-4 p-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pipeline-name">Name</Label>
            <Input
              id="pipeline-name"
              value={name}
              maxLength={PIPELINE_NAME_MAX_CHARACTERS}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Avatar</Label>
            <PipelineRolePicker value={role} onValueChange={setRole} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pipeline-description">Description</Label>
            <Textarea
              id="pipeline-description"
              value={description}
              maxLength={PIPELINE_DESCRIPTION_MAX_CHARACTERS}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <StatusField
            savedStatus={pipeline.status}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
          />

          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}
        </div>

        <ListBoxFooter>
          <Button
            type="submit"
            className="cursor-pointer"
            disabled={isSubmitting || name.trim() === ""}
          >
            {isSubmitting ? "Saving…" : "Save details"}
          </Button>
        </ListBoxFooter>
      </ListBox>
    </form>
  );
}
