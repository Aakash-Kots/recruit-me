"use client";

import {
  ArrowDown,
  ArrowUp,
  DotsSixVertical,
  DotsThreeVertical,
  Plus,
  Trash,
} from "@phosphor-icons/react";
import { Reorder, useDragControls } from "motion/react";
import {
  ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS,
  ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS,
  ASSESSMENT_FOLLOW_UP_STARTER_QUESTIONS,
} from "@/lib/constants/assessments";
import { createFollowUpQuestionDraft } from "@/lib/helpers/assessments/create-follow-up-question-draft";
import { swapArrayItems } from "@/lib/helpers/common/swap-array-items";
import type {
  FollowUpQuestionDraft,
  FollowUpStarterQuestion,
} from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shadcn-components/input-group";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";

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

type FollowUpQuestionMenuProps = {
  position: number;
  isFirst: boolean;
  isLast: boolean;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type FollowUpStarterChipsProps = {
  starters: readonly FollowUpStarterQuestion[];
  onPick: (starter: FollowUpStarterQuestion) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTER_VISIBLE_FROM_CHARACTERS = 400;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A minutes field mid-edit may be blank or out of range; it counts as nothing
// here and the footer names the problem.
/** The answer time the questions suggest in total, in whole minutes. */
function sumSuggestedMinutes(
  questions: readonly FollowUpQuestionDraft[],
): number {
  return questions.reduce((total, question) => {
    const minutes = Number(question.suggestedMinutes);
    return Number.isFinite(minutes) && minutes > 0 ? total + minutes : total;
  }, 0);
}

// A blank last question is the one Add question or switching on just made, so a
// starter fills it rather than leaving an empty row behind.
/** The questions with the starter written into the blank last one, or added after them. */
function placeStarterQuestion(
  questions: readonly FollowUpQuestionDraft[],
  starter: FollowUpStarterQuestion,
): FollowUpQuestionDraft[] {
  const written = {
    prompt: starter.prompt,
    suggestedMinutes: String(starter.suggestedMinutes),
  };
  const lastQuestion = questions.at(-1);
  if (lastQuestion !== undefined && lastQuestion.prompt.trim() === "") {
    return questions.map((entry) =>
      entry.key === lastQuestion.key ? { ...entry, ...written } : entry,
    );
  }
  return [...questions, { key: crypto.randomUUID(), ...written }];
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The menu is the keyboard path for reordering, since dragging needs a pointer.
/** A question's overflow menu: move it up or down, or remove it. */
function FollowUpQuestionMenu({
  position,
  isFirst,
  isLast,
  onMove,
  onRemove,
}: FollowUpQuestionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Question ${position} actions`}
          className="text-muted-foreground cursor-pointer"
        >
          <DotsThreeVertical aria-hidden weight="bold" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={isFirst}
          className="cursor-pointer"
          onSelect={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isLast}
          className="cursor-pointer"
          onSelect={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
          Move down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="cursor-pointer"
          onSelect={onRemove}
        >
          <Trash aria-hidden />
          Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Only the grip starts a drag, so selecting text in the prompt never moves the row.
/** One numbered, draggable question: its prompt, its suggested answer time, and its menu. */
function FollowUpQuestionRow({
  question,
  position,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: FollowUpQuestionRowProps) {
  const dragControls = useDragControls();
  const isCounterVisible =
    question.prompt.length >= COUNTER_VISIBLE_FROM_CHARACTERS;

  return (
    <Reorder.Item
      as="li"
      value={question}
      dragListener={false}
      dragControls={dragControls}
      className="bg-background relative grid first:rounded-t-lg last:rounded-b-lg grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-start gap-2 px-2 py-2"
    >
      <button
        type="button"
        aria-label={`Drag question ${position}`}
        className="text-muted-foreground hover:text-foreground flex h-8 w-5 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
        onPointerDown={(event) => dragControls.start(event)}
      >
        <DotsSixVertical aria-hidden weight="bold" className="size-4" />
      </button>
      <span className="text-muted-foreground flex h-8 items-center font-mono text-xs tabular-nums">
        {position}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Textarea
          aria-label={`Question ${position}`}
          rows={1}
          maxLength={ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS}
          placeholder="Ask something about their code…"
          value={question.prompt}
          className="min-h-8 resize-none rounded-none border-0 bg-transparent px-1 py-1.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
          onChange={(event) =>
            onChange({ ...question, prompt: event.target.value })
          }
        />
        {isCounterVisible ? (
          <span className="text-muted-foreground px-1 font-mono text-xs tabular-nums">
            {question.prompt.length}/
            {ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS}
          </span>
        ) : null}
      </div>
      <InputGroup className="h-8 w-[5.5rem]">
        <InputGroupInput
          aria-label={`Suggested answer time for question ${position}`}
          type="number"
          inputMode="numeric"
          min={ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES}
          max={ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES}
          value={question.suggestedMinutes}
          className="tabular-nums"
          onChange={(event) =>
            onChange({ ...question, suggestedMinutes: event.target.value })
          }
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>min</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <FollowUpQuestionMenu
        position={position}
        isFirst={isFirst}
        isLast={isLast}
        onMove={onMove}
        onRemove={onRemove}
      />
    </Reorder.Item>
  );
}

/** One-click starter questions, each a pill that writes its question into the list. */
function FollowUpStarterChips({ starters, onPick }: FollowUpStarterChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs">Try:</span>
      {starters.map((starter) => (
        <Button
          key={starter.label}
          type="button"
          variant="outline"
          size="sm"
          className="h-7 cursor-pointer rounded-full px-3 text-xs font-normal"
          onClick={() => onPick(starter)}
        >
          {starter.label}
        </Button>
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Asked in this order, one chapter of the recording each; the total is a guide
// for the candidate, not a limit.
/** The ordered follow-up questions, each editable, draggable and removable, with Add and starter questions up to the cap. */
export function FollowUpQuestionList({
  questions,
  onChange,
}: FollowUpQuestionListProps) {
  const isAtCap = questions.length >= ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS;
  const isLastBlank = questions.at(-1)?.prompt.trim() === "";
  const askedPrompts = new Set(
    questions.map((question) => question.prompt.trim()),
  );
  const unusedStarters = ASSESSMENT_FOLLOW_UP_STARTER_QUESTIONS.filter(
    (starter) => !askedPrompts.has(starter.prompt),
  );
  const canPlaceStarter = !isAtCap || isLastBlank;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          Questions
        </Label>
        <span className="text-muted-foreground text-xs tabular-nums">
          {questions.length} of {ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS} · ~
          {sumSuggestedMinutes(questions)} min
        </span>
      </div>
      {questions.length === 0 ? null : (
        <Reorder.Group
          as="ol"
          axis="y"
          values={[...questions]}
          onReorder={onChange}
          className="border-border divide-border flex flex-col divide-y rounded-lg border"
        >
          {questions.map((question, index) => (
            <FollowUpQuestionRow
              key={question.key}
              question={question}
              position={index + 1}
              isFirst={index === 0}
              isLast={index === questions.length - 1}
              onChange={(next) =>
                onChange(
                  questions.map((entry) =>
                    entry.key === next.key ? next : entry,
                  ),
                )
              }
              onMove={(offset) =>
                onChange(swapArrayItems({ items: questions, index, offset }))
              }
              onRemove={() =>
                onChange(
                  questions.filter((entry) => entry.key !== question.key),
                )
              }
            />
          ))}
        </Reorder.Group>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isAtCap}
          className="cursor-pointer"
          onClick={() =>
            onChange([...questions, createFollowUpQuestionDraft()])
          }
        >
          <Plus aria-hidden />
          {isAtCap
            ? `${ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS} questions at most`
            : "Add question"}
        </Button>
        {canPlaceStarter && unusedStarters.length > 0 ? (
          <FollowUpStarterChips
            starters={unusedStarters}
            onPick={(starter) =>
              onChange(placeStarterQuestion(questions, starter))
            }
          />
        ) : null}
      </div>
    </div>
  );
}
