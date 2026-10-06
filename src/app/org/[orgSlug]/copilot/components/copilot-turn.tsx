"use client";

import { memo, type ReactNode } from "react";
import { ArrowClockwise, Copy, WarningCircle } from "@phosphor-icons/react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { toast } from "sonner";
import { CopilotActionCard } from "@/app/org/[orgSlug]/copilot/components/copilot-action-card";
import { CopilotLiveStatus } from "@/app/org/[orgSlug]/copilot/components/copilot-live-status";
import { CopilotMessage } from "@/app/org/[orgSlug]/copilot/components/copilot-message";
import { CopilotStepsSummary } from "@/app/org/[orgSlug]/copilot/components/copilot-steps-summary";
import { COPILOT_TURN_FAILURE_COPY } from "@/lib/constants/copilot";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import {
  CopilotMessageStatus,
  type CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { buildCompanyCitationLinks } from "@/lib/helpers/company-context/build-company-citation-links";
import { areCopilotTurnsEqual } from "@/lib/helpers/copilot/are-copilot-turns-equal";
import { stripCopilotEntityLinks } from "@/lib/helpers/copilot/strip-copilot-entity-links";
import { toCopilotLiveStatus } from "@/lib/helpers/copilot/to-copilot-live-status";
import type { CopilotActionViewer, CopilotTurnView } from "@/lib/types/copilot";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotTurnProps = {
  turn: CopilotTurnView;
  /** Set only on the thread's last turn, when its author may ask it again. */
  onResend: (() => void) | null;
  /** Set only on the thread's last turn while the copilot is still answering it. */
  isLive: boolean;
  viewer: CopilotActionViewer;
  /** False for turns already on screen when the thread opened, so history never animates in. */
  animateEntrance: boolean;
};

type AnswerActionsProps = {
  answerText: string;
  onResend: (() => void) | null;
};

type AnswerActionButtonProps = {
  label: string;
  icon: ReactNode;
  onClick: () => void;
};

type TurnFailureNoticeProps = {
  failure: CopilotTurnFailure;
  onResend: (() => void) | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The prompt carries no citations, so it links nothing.
const NO_CITATION_LINKS: ReadonlyMap<string, string> = new Map();

const ENTRANCE_TRANSITION: Transition = { duration: 0.18, ease: "easeOut" };

// The answer block follows the bubble a beat later, so the send reads as a reply.
const ANSWER_ENTRANCE_TRANSITION: Transition = {
  ...ENTRANCE_TRANSITION,
  delay: 0.08,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every turn is rebuilt on each streamed frame, so without this the whole thread
// would re-render (and re-parse its Markdown) per token, not just the live turn.
/** Whether a turn's props changed in a way it would render differently. */
function areTurnPropsEqual(
  previous: CopilotTurnProps,
  next: CopilotTurnProps,
): boolean {
  return (
    areCopilotTurnsEqual(previous.turn, next.turn) &&
    previous.onResend === next.onResend &&
    previous.isLive === next.isLive &&
    previous.viewer === next.viewer &&
    previous.animateEntrance === next.animateEntrance
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One icon-only answer action, named by its tooltip. */
function AnswerActionButton({ label, icon, onClick }: AnswerActionButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          className="size-7 cursor-pointer opacity-40 transition-opacity hover:opacity-100 focus-visible:opacity-100"
          onClick={onClick}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// Asking again appends a new turn; the old answer stays as it was.
/** A completed answer's actions: copy it, and ask it again when the author may. */
function AnswerActions({ answerText, onResend }: AnswerActionsProps) {
  function handleCopyAnswer(): void {
    navigator.clipboard.writeText(stripCopilotEntityLinks(answerText)).then(
      () => toast.success("Answer copied"),
      () => toast.error("Could not copy the answer"),
    );
  }

  return (
    <div className="flex items-center gap-0.5">
      <AnswerActionButton
        label="Copy answer"
        icon={<Copy />}
        onClick={handleCopyAnswer}
      />
      {onResend !== null && (
        <AnswerActionButton
          label="Ask again"
          icon={<ArrowClockwise />}
          onClick={onResend}
        />
      )}
    </div>
  );
}

// Fixed copy only: the raw error is model-chain diagnostics, not something to read.
/** Why the turn ended without an answer, with Retry when its author may ask again. */
function TurnFailureNotice({ failure, onResend }: TurnFailureNoticeProps) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-muted/50 px-4 py-3">
      <WarningCircle className="size-4 shrink-0 text-muted-foreground" />
      <p className="flex-1 text-sm text-muted-foreground">
        {COPILOT_TURN_FAILURE_COPY[failure]}
      </p>
      {onResend !== null && (
        <Button
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={onResend}
        >
          <ArrowClockwise />
          Retry
        </Button>
      )}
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
/** One question and its answer: the prompt, the folded steps, the prose, its cards and actions. */
export const CopilotTurn = memo(function CopilotTurn({
  turn,
  onResend,
  isLive,
  viewer,
  animateEntrance,
}: CopilotTurnProps) {
  const { user, steps, actions, segments, status, durationMs, failure } = turn;
  const prefersReducedMotion = useReducedMotion();
  const hasAnswer =
    steps.length > 0 || actions.length > 0 || segments.length > 0;
  // One slot at the bottom of the answer, so it never remounts as rows arrive.
  const liveStatus = isLive ? toCopilotLiveStatus({ steps, segments }) : null;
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
      <motion.div
        initial={animateEntrance ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={
          prefersReducedMotion ? REDUCED_MOTION_TRANSITION : ENTRANCE_TRANSITION
        }
      >
        <CopilotMessage message={user} citationLinks={NO_CITATION_LINKS} />
      </motion.div>
      {(hasAnswer || isLive) && (
        <motion.div
          className="flex flex-col gap-2"
          initial={animateEntrance ? { opacity: 0, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={
            prefersReducedMotion
              ? REDUCED_MOTION_TRANSITION
              : ANSWER_ENTRANCE_TRANSITION
          }
        >
          {steps.length > 0 && (
            <CopilotStepsSummary steps={steps} durationMs={durationMs} />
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
          {liveStatus !== null && <CopilotLiveStatus label={liveStatus} />}
          {/* A turn failed by a closed socket has no rows, so "Not sent." covers it. */}
          {failure !== null && (
            <TurnFailureNotice failure={failure} onResend={onResend} />
          )}
          {!isLive &&
            status === CopilotMessageStatus.Completed &&
            answerText !== "" && (
              <motion.div
                initial={animateEntrance ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={
                  prefersReducedMotion
                    ? REDUCED_MOTION_TRANSITION
                    : ENTRANCE_TRANSITION
                }
              >
                <AnswerActions answerText={answerText} onResend={onResend} />
              </motion.div>
            )}
        </motion.div>
      )}
    </div>
  );
}, areTurnPropsEqual);
