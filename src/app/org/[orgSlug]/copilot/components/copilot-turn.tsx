"use client";

import { Copy, Sparkle } from "@phosphor-icons/react";
import { toast } from "sonner";
import { CopilotActionCard } from "@/app/org/[orgSlug]/copilot/components/copilot-action-card";
import { CopilotMessage } from "@/app/org/[orgSlug]/copilot/components/copilot-message";
import { CopilotStepsSummary } from "@/app/org/[orgSlug]/copilot/components/copilot-steps-summary";
import { CopilotThinkingIndicator } from "@/app/org/[orgSlug]/copilot/components/copilot-thinking-indicator";
import {
  COPILOT_DEFAULT_RANKING_POLICY,
  COPILOT_POLICY_FOOTNOTE,
} from "@/lib/constants/copilot";
import { CopilotMessageStatus } from "@/lib/enums/copilot";
import { buildCompanyCitationLinks } from "@/lib/helpers/company-context/build-company-citation-links";
import type {
  CopilotActionViewer,
  CopilotTurnView,
} from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The failure a retryable turn shows, and how to ask its question again. */
type CopilotTurnRetry = {
  error: string | null;
  onRetry: () => void;
};

type CopilotTurnProps = {
  turn: CopilotTurnView;
  /** Set only on the thread's last turn, when it failed and the author may resend. */
  retry: CopilotTurnRetry | null;
  /** Set only on the thread's last turn while the copilot is still answering it. */
  isLive: boolean;
  viewer: CopilotActionViewer;
};

type AnswerFooterProps = {
  answerText: string;
};

type RetryNoticeProps = {
  retry: CopilotTurnRetry;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The prompt carries no citations, so it links nothing.
const NO_CITATION_LINKS: ReadonlyMap<string, string> = new Map();

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The footnote sits where the policy applies, under an answer, rather than on the
// composer where it would be read on every keystroke.
/** A completed answer's policy footnote and its hover copy button. */
function AnswerFooter({ answerText }: AnswerFooterProps) {
  function handleCopyAnswer(): void {
    navigator.clipboard.writeText(answerText).then(
      () => toast.success("Answer copied"),
      () => toast.error("Could not copy the answer"),
    );
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">
        ─ {COPILOT_POLICY_FOOTNOTE[COPILOT_DEFAULT_RANKING_POLICY]}
      </p>
      {answerText !== "" && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy answer"
          className="size-7 cursor-pointer opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={handleCopyAnswer}
        >
          <Copy />
        </Button>
      )}
    </div>
  );
}

/** Why the turn failed, with the button that asks the same question again. */
function RetryNotice({ retry }: RetryNoticeProps) {
  return (
    <div className="flex flex-col items-start gap-2">
      {retry.error !== null && (
        <p className="text-xs text-destructive">{retry.error}</p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={retry.onRetry}
      >
        Try again
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The steps line sits once above all of the turn's prose even though rounds
// interleave text and tools, so the narration reads as one answer; the action
// cards follow the prose in call order, so the answer explains them first.
// A live turn reads from the socket, not its rows: until the first frame lands
// (minting, connecting, the model's first token) it has no rows at all, and
// between rounds every row is settled though the answer is not done.
/** One question and its answer: the prompt, the folded steps, the prose, its cards and footer. */
export function CopilotTurn({ turn, retry, isLive, viewer }: CopilotTurnProps) {
  const { user, steps, actions, segments, status, durationMs } = turn;
  const hasAnswer =
    steps.length > 0 || actions.length > 0 || segments.length > 0;
  const answerText = segments
    .map((segment) => segment.text)
    .filter((text) => text !== "")
    .join("\n\n");
  const citationLinks = buildCompanyCitationLinks({
    steps,
    orgSlug: viewer.orgSlug,
  });

  return (
    <div className="flex flex-col gap-4">
      <CopilotMessage message={user} citationLinks={NO_CITATION_LINKS} />
      {(hasAnswer || isLive) && (
        <div className="group flex flex-col gap-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkle weight="fill" className="text-primary" />
            Copilot
          </p>
          {!hasAnswer && <CopilotThinkingIndicator />}
          {steps.length > 0 && (
            <CopilotStepsSummary
              steps={steps}
              durationMs={durationMs}
              isStreaming={isLive}
            />
          )}
          {segments.map((segment) => (
            <CopilotMessage
              key={segment.ordinal}
              message={segment}
              citationLinks={citationLinks}
            />
          ))}
          {actions.map(
            (row) =>
              row.action !== null && (
                <CopilotActionCard
                  key={row.ordinal}
                  action={row.action}
                  viewer={viewer}
                />
              ),
          )}
          {!isLive && status === CopilotMessageStatus.Completed && (
            <AnswerFooter answerText={answerText} />
          )}
        </div>
      )}
      {retry !== null && <RetryNotice retry={retry} />}
    </div>
  );
}
