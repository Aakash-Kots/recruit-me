"use client";

import { ArrowDown, ArrowUp, Plus, Trash } from "@phosphor-icons/react";
import {
  ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS,
  ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import { createFollowUpQuestionDraft } from "@/lib/helpers/assessments/create-follow-up-question-draft";
import { swapArrayItems } from "@/lib/helpers/common/swap-array-items";
import type { FollowUpQuestionDraft } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/shadcn-components/input-group";
import { Label } from "@/shadcn-components/label";
import { RowIconButton } from "@/shared-components/row-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpQuestionListProps = {
  questions: readonly FollowUpQuestionDraft[];
  onChange: (next: FollowUpQuestionDraft[]) => void;
};

type FollowUpQuestionRowProps = {
  question: FollowUpQuestionDraft;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (next: FollowUpQuestionDraft) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A minutes field mid-edit may be blank or out of range; it counts as nothing
// here and the footer names the problem.
/** The answer time the questions suggest in total, in whole minutes. */
function sumSuggestedMinutes(questions: readonly FollowUpQuestionDraft[]): number {
  return questions.reduce((total, question) => {
    const minutes = Number(question.suggestedMinutes);
    return Number.isFinite(minutes) && minutes > 0 ? total + minutes : total;
  }, 0);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One numbered question: its prompt, its suggested answer time, and its move and remove controls. */
function FollowUpQuestionRow({
  question,
  position,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: FollowUpQuestionRowProps) {
  return (
    <li className="border-border flex gap-3 rounded-lg border p-3">
      <span className="text-muted-foreground pt-2 font-mono text-xs tabular-nums">
        {position}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <InputGroup>
          <InputGroupTextarea
            aria-label={`Question ${position}`}
            rows={2}
            maxLength={ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS}
            placeholder="Walk us through the trade-off you made in…"
            value={question.prompt}
            onChange={(event) => onChange({ ...question, prompt: event.target.value })}
          />
          <InputGroupAddon align="block-end">
            <InputGroupText className="ml-auto font-mono text-xs tabular-nums">
              {question.prompt.length}/{ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS}
            </InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <div className="flex items-center justify-between gap-2">
          <InputGroup className="w-36">
            <InputGroupInput
              aria-label={`Suggested answer time for question ${position}`}
              type="number"
              inputMode="numeric"
              min={ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES}
              max={ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES}
              value={question.suggestedMinutes}
              onChange={(event) =>
                onChange({ ...question, suggestedMinutes: event.target.value })
              }
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>min</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          <div className="flex items-center gap-0.5">
            <RowIconButton
              label="Move up"
              icon={ArrowUp}
              isDisabled={isFirst}
              onClick={() => onMove(-1)}
            />
            <RowIconButton
              label="Move down"
              icon={ArrowDown}
              isDisabled={isLast}
              onClick={() => onMove(1)}
            />
            <RowIconButton
              label="Remove question"
              icon={Trash}
              isDisabled={false}
              onClick={onRemove}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Asked in this order, one chapter of the recording each; the total is a guide
// for the candidate, not a limit.
/** The ordered follow-up questions, each editable, movable and removable, with an Add up to the cap. */
export function FollowUpQuestionList({ questions, onChange }: FollowUpQuestionListProps) {
  const isAtCap = questions.length >= ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label>What should they answer?</Label>
        <span className="text-muted-foreground text-xs tabular-nums">
          ~{sumSuggestedMinutes(questions)} min of answers
        </span>
      </div>
      {questions.length === 0 ? null : (
        <ol className="flex flex-col gap-2">
          {questions.map((question, index) => (
            <FollowUpQuestionRow
              key={question.key}
              question={question}
              position={index + 1}
              isFirst={index === 0}
              isLast={index === questions.length - 1}
              onChange={(next) =>
                onChange(questions.map((entry) => (entry.key === next.key ? next : entry)))
              }
              onMove={(offset) => onChange(swapArrayItems({ items: questions, index, offset }))}
              onRemove={() =>
                onChange(questions.filter((entry) => entry.key !== question.key))
              }
            />
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAtCap}
        className="cursor-pointer self-start"
        onClick={() => onChange([...questions, createFollowUpQuestionDraft()])}
      >
        <Plus aria-hidden />
        {isAtCap
          ? `${ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS} questions at most`
          : "Add question"}
      </Button>
    </div>
  );
}
