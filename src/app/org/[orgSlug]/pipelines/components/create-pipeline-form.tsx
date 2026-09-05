"use client";

import { Plus, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createWorkspacePipeline } from "@/app/org/[orgSlug]/actions";
import {
  PIPELINE_DESCRIPTION_MAX_CHARACTERS,
  PIPELINE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/pipelines";
import { buildOrgPipelineRoute } from "@/lib/helpers/routes/build-org-route";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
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

/** Names a pipeline and opens its board once the stages exist. */
export function CreatePipelineForm({
  organizationId,
  orgSlug,
}: CreatePipelineFormProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await createWorkspacePipeline({
      organizationId,
      name,
      description: description.trim() === "" ? null : description,
    });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsOpen(false);
    router.push(
      buildOrgPipelineRoute({ slug: orgSlug, pipelineId: result.data.id }),
    );
    router.refresh();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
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
            <Label htmlFor="pipeline-name">Name</Label>
            <Input
              id="pipeline-name"
              value={name}
              maxLength={PIPELINE_NAME_MAX_CHARACTERS}
              placeholder="Senior backend engineer"
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pipeline-description">Description</Label>
            <Textarea
              id="pipeline-description"
              value={description}
              maxLength={PIPELINE_DESCRIPTION_MAX_CHARACTERS}
              placeholder="What this role is, so the team shortlists for the same thing."
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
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
