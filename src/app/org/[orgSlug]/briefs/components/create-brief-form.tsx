"use client";

import { Plus, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS } from "@/lib/constants/assessments";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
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

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateBriefFormProps = {
  organizationId: string;
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only the title is asked for here: the brief and its rubric are far too much
// to write in a dialog, so creation hands straight over to the editor page.
/** Names a brief and opens its editor. */
export function CreateBriefForm({
  organizationId,
  orgSlug,
}: CreateBriefFormProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await createWorkspaceBrief({ organizationId, title });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsOpen(false);
    router.push(buildOrgBriefRoute({ slug: orgSlug, briefId: result.data.id }));
    router.refresh();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="cursor-pointer">
          <Plus aria-hidden />
          New brief
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New brief</DialogTitle>
            <DialogDescription>
              A brief is the project you ask candidates to build. It starts as a
              draft with a standard rubric you can rewrite.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="brief-title">Title</Label>
            <Input
              id="brief-title"
              value={title}
              maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
              placeholder="Build a rate-limited job queue"
              autoFocus
              onChange={(event) => setTitle(event.target.value)}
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
              disabled={isSubmitting || title.trim() === ""}
            >
              {isSubmitting ? "Creating…" : "Create brief"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
