"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeWorkspaceAssessment } from "@/app/org/[orgSlug]/actions";
import type { RoleStageSummary } from "@/lib/types/roles";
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

type CompleteAssessmentDialogProps = {
  organizationId: string;
  assessmentId: string;
  stages: RoleStageSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Completing and moving the lead are one submit, because the decision about the
// candidate usually is the outcome of the assessment.
/** The header's Complete button: closes a submitted assessment and, when it decided one, the move that follows. */
export function CompleteAssessmentDialog({
  organizationId,
  assessmentId,
  stages,
}: CompleteAssessmentDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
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

    setIsOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="cursor-pointer">
          Complete
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Complete this assessment?</DialogTitle>
            <DialogDescription>
              Closes the assessment for good. You can move the candidate to
              another stage in the same step.
            </DialogDescription>
          </DialogHeader>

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
            <Select
              value={toStageId}
              disabled={isBusy}
              onValueChange={setToStageId}
            >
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

          <DialogFooter>
            <Button
              type="submit"
              disabled={isBusy}
              className="cursor-pointer"
            >
              {isBusy ? "Completing…" : "Complete assessment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
