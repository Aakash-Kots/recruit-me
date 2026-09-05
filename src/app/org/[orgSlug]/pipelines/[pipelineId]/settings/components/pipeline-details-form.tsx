"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateWorkspacePipeline } from "@/app/org/[orgSlug]/actions";
import {
  PIPELINE_DESCRIPTION_MAX_CHARACTERS,
  PIPELINE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/pipelines";
import { PipelineStatus } from "@/lib/enums/pipelines";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineDetailsFormProps = {
  organizationId: string;
  pipeline: PipelineSummary;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Renames the pipeline and decides whether anybody new can be added to it. */
export function PipelineDetailsForm({
  organizationId,
  pipeline,
}: PipelineDetailsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(pipeline.name);
  const [description, setDescription] = useState(pipeline.description ?? "");
  const [isOpen, setIsOpen] = useState(
    pipeline.status === PipelineStatus.Open,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await updateWorkspacePipeline({
      organizationId,
      pipelineId: pipeline.id,
      name,
      description: description.trim() === "" ? null : description,
      status: isOpen ? PipelineStatus.Open : PipelineStatus.Closed,
    });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
            <Label htmlFor="pipeline-description">Description</Label>
            <Textarea
              id="pipeline-description"
              value={description}
              maxLength={PIPELINE_DESCRIPTION_MAX_CHARACTERS}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label htmlFor="pipeline-open">Open</Label>
              <span className="text-muted-foreground text-sm">
                Closing it stops new people being shortlisted; everyone already
                in it stays.
              </span>
            </div>
            <Switch
              id="pipeline-open"
              checked={isOpen}
              className="cursor-pointer"
              onCheckedChange={setIsOpen}
            />
          </div>

          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <Button
            type="submit"
            className="w-fit cursor-pointer"
            disabled={isSubmitting || name.trim() === ""}
          >
            {isSubmitting ? "Saving…" : "Save details"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
