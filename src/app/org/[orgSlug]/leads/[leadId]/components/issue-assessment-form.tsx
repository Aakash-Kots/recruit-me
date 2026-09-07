"use client";

import { PaperPlaneTilt, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { issueLeadAssessment } from "@/app/org/[orgSlug]/actions";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueAssessmentFormProps = {
  organizationId: string;
  leadId: string;
  /** The workspace's active briefs, the only ones that can be issued. */
  briefs: AssessmentBriefSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The due date is optional here: left blank, provisioning derives it from the
// chosen brief's deadline at acceptance, which is the common case.
/** Issue an active brief to this lead, opening a dialog to pick which. */
export function IssueAssessmentForm({
  organizationId,
  leadId,
  briefs,
}: IssueAssessmentFormProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [briefId, setBriefId] = useState("");
  const [dueAtLocal, setDueAtLocal] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await issueLeadAssessment({
      organizationId,
      leadId,
      briefId,
      dueAt: dueAtLocal === "" ? null : new Date(dueAtLocal).toISOString(),
    });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsOpen(false);
    setBriefId("");
    setDueAtLocal("");
    router.refresh();
  }

  if (briefs.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        Publish a brief to issue an assessment to this lead.
      </p>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="w-fit cursor-pointer">
          <PaperPlaneTilt aria-hidden />
          Issue assessment
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Issue an assessment</DialogTitle>
            <DialogDescription>
              The candidate is invited to build the brief. A private repository
              is created once they accept.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assessment-brief">Brief</Label>
            <Select value={briefId} onValueChange={setBriefId}>
              <SelectTrigger id="assessment-brief" className="cursor-pointer">
                <SelectValue placeholder="Choose a brief" />
              </SelectTrigger>
              <SelectContent>
                {briefs.map((brief) => (
                  <SelectItem
                    key={brief.id}
                    value={brief.id}
                    className="cursor-pointer"
                  >
                    {brief.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assessment-due">Due date (optional)</Label>
            <Input
              id="assessment-due"
              type="datetime-local"
              value={dueAtLocal}
              className="cursor-pointer"
              onChange={(event) => setDueAtLocal(event.target.value)}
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
              disabled={isSubmitting || briefId === ""}
            >
              {isSubmitting ? "Issuing…" : "Issue assessment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
