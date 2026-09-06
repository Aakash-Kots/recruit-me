"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { submitAssessmentWork } from "@/app/dashboard/actions";
import type { AssessmentPullRequestOption } from "@/lib/types/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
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

type SubmitAssessmentFormProps = {
  assessmentId: string;
  /** Open and merged pull requests, newest first. */
  pullRequests: AssessmentPullRequestOption[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Submitting freezes the repository, so the candidate picks the pull request
// that is their final answer rather than the platform guessing at it.
/** Pick a pull request and submit it as the assessment's final work. */
export function SubmitAssessmentForm({
  assessmentId,
  pullRequests,
}: SubmitAssessmentFormProps) {
  const router = useRouter();
  const firstPullRequest = pullRequests[0];
  const [selectedNumber, setSelectedNumber] = useState(
    firstPullRequest ? String(firstPullRequest.number) : "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (pullRequests.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        Open a pull request in your repository, then refresh this page to submit
        it.
      </p>
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    const result = await submitAssessmentWork({
      assessmentId,
      pullRequestNumber: Number(selectedNumber),
    });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="submission-pull-request">Pull request</Label>
        <Select value={selectedNumber} onValueChange={setSelectedNumber}>
          <SelectTrigger id="submission-pull-request" className="cursor-pointer">
            <SelectValue placeholder="Choose a pull request" />
          </SelectTrigger>
          <SelectContent>
            {pullRequests.map((pullRequest) => (
              <SelectItem
                key={pullRequest.number}
                value={String(pullRequest.number)}
                className="cursor-pointer"
              >
                #{pullRequest.number} {pullRequest.title}
                {pullRequest.isMerged ? " (merged)" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
        disabled={isSubmitting || selectedNumber === ""}
      >
        {isSubmitting ? "Submitting…" : "Submit work"}
      </Button>
    </form>
  );
}
