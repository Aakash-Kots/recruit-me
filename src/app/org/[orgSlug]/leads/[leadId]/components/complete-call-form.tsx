"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeLeadCall } from "@/app/org/[orgSlug]/actions";
import {
  CALL_OUTCOME_STATUSES,
  CALL_STATUS_LABELS,
  CALL_SUMMARY_MAX_CHARACTERS,
} from "@/lib/constants/calls";
import { CallStatus } from "@/lib/enums/calls";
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
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompleteCallFormProps = {
  organizationId: string;
  callId: string;
  stages: PipelineStageSummary[];
  onClose: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The outcome and the decision are one submit, because a workspace that has to
// remember to move the lead afterwards mostly does not.
/** Records how a call went and, when it decided one, the move that follows. */
export function CompleteCallForm({
  organizationId,
  callId,
  stages,
  onClose,
}: CompleteCallFormProps) {
  const router = useRouter();
  const [status, setStatus] = useState<
    (typeof CALL_OUTCOME_STATUSES)[number]
  >(CallStatus.Completed);
  const [summary, setSummary] = useState("");
  const [isMovingLead, setIsMovingLead] = useState(false);
  const [toStageId, setToStageId] = useState(stages[0]?.id ?? "");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);

    const result = await completeLeadCall({
      organizationId,
      callId,
      status,
      summary: summary.trim() === "" ? null : summary,
      toStageId: isMovingLead && toStageId !== "" ? toStageId : null,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    onClose();
    router.refresh();
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`call-outcome-${callId}`}>How it went</Label>
        <Select
          value={status}
          onValueChange={(value) =>
            setStatus(value as (typeof CALL_OUTCOME_STATUSES)[number])
          }
        >
          <SelectTrigger
            id={`call-outcome-${callId}`}
            className="cursor-pointer"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CALL_OUTCOME_STATUSES.map((option) => (
              <SelectItem
                key={option}
                value={option}
                className="cursor-pointer"
              >
                {CALL_STATUS_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Textarea
        value={summary}
        maxLength={CALL_SUMMARY_MAX_CHARACTERS}
        placeholder="What was said, and what it settled"
        aria-label="Call summary"
        onChange={(event) => setSummary(event.target.value)}
      />

      <div className="flex items-center gap-2">
        <Switch
          id={`call-move-${callId}`}
          checked={isMovingLead}
          className="cursor-pointer"
          onCheckedChange={setIsMovingLead}
        />
        <Label htmlFor={`call-move-${callId}`} className="cursor-pointer">
          And move them to
        </Label>
      </div>

      {isMovingLead ? (
        <Select value={toStageId} onValueChange={setToStageId}>
          <SelectTrigger aria-label="Stage to move to" className="cursor-pointer">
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

      <div className="flex items-center gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={isBusy}
          className="cursor-pointer"
        >
          Save outcome
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="cursor-pointer"
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
