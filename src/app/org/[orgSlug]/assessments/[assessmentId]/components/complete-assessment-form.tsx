"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeWorkspaceAssessment } from "@/app/org/[orgSlug]/actions";
import type { PipelineStageSummary } from "@/lib/types/pipelines";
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
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteAssessmentFormProps = {
  organizationId: string;
  assessmentId: string;
  stages: PipelineStageSummary[];
  hasCompleteScoreSet: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Completing and moving the lead are one submit, because the decision about the
// candidate usually is the outcome of the review.
/** Closes a reviewed assessment and, when it decided one, the move that follows. */
export function CompleteAssessmentForm({
  organizationId,
  assessmentId,
  stages,
  hasCompleteScoreSet,
}: CompleteAssessmentFormProps) {
  const router = useRouter();
  const [isMovingLead, setIsMovingLead] = useState(false);
  const [toStageId, setToStageId] = useState(stages[0]?.id ?? "");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);

    const result = await completeWorkspaceAssessment({
      organizationId,
      assessmentId,
      toStageId: isMovingLead && toStageId !== "" ? toStageId : null,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    router.refresh();
  }

  return (
    <form className="flex max-w-2xl flex-col gap-3" onSubmit={handleSubmit}>
      <div className="flex items-center gap-2">
        <Switch
          id={`assessment-move-${assessmentId}`}
          checked={isMovingLead}
          disabled={isBusy}
          className="cursor-pointer"
          onCheckedChange={setIsMovingLead}
        />
        <Label
          htmlFor={`assessment-move-${assessmentId}`}
          className="cursor-pointer"
        >
          And move them to
        </Label>
      </div>

      {isMovingLead ? (
        <Select value={toStageId} disabled={isBusy} onValueChange={setToStageId}>
          <SelectTrigger
            aria-label="Stage to move to"
            className="cursor-pointer"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {stages.map((stage) => (
              <SelectItem
                key={stage.id}
                value={stage.id}
                className="cursor-pointer"
              >
                {stage.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {/* Disabled rather than reported: a reviewer who covered half the rubric
          needs to know that before pressing the button, not after. */}
      {hasCompleteScoreSet ? null : (
        <p className="text-muted-foreground text-xs">
          One reviewer has to score every criterion before this can be completed
        </p>
      )}

      <Button
        type="submit"
        size="sm"
        disabled={isBusy || !hasCompleteScoreSet}
        className="w-fit cursor-pointer"
      >
        {isBusy ? "Completing…" : "Complete assessment"}
      </Button>
    </form>
  );
}
