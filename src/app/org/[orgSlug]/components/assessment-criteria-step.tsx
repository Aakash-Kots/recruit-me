"use client";

import { CaretDown, DotsSixVertical, Plus, X } from "@phosphor-icons/react";
import { Reorder, useDragControls } from "motion/react";
import { type KeyboardEvent, useState } from "react";
import {
  SUCCESS_CRITERIA_MAX,
  SUCCESS_CRITERION_PRIORITIES,
  SUCCESS_CRITERION_PRIORITY_LABELS,
  SUCCESS_CRITERION_TEXT_MAX_CHARS,
} from "@/lib/constants/success-criteria";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { createSuccessCriterionDraft } from "@/lib/helpers/assessments/create-success-criterion-draft";
import { cn } from "@/lib/helpers/common/cn";
import { swapArrayItems } from "@/lib/helpers/common/swap-array-items";
import type { SuccessCriterionDraft } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { Input } from "@/shadcn-components/input";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentCriteriaStepProps = {
  criteria: readonly SuccessCriterionDraft[];
  onChange: (next: SuccessCriterionDraft[]) => void;
};

type CriterionRowProps = {
  criterion: SuccessCriterionDraft;
  position: number;
  onChange: (next: SuccessCriterionDraft) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type PriorityPillProps = {
  position: number;
  value: SuccessCriterionPriority;
  onValueChange: (priority: SuccessCriterionPriority) => void;
};

type CriterionComposerProps = {
  count: number;
  onAdd: (text: string) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTER_VISIBLE_FROM_CHARACTERS = 200;

// Weight falls with priority: Must is filled, Should outlined, Nice to have bare.
const PRIORITY_PILL_CLASSES: Readonly<
  Record<SuccessCriterionPriority, string>
> = {
  [SuccessCriterionPriority.Must]:
    "bg-foreground text-background hover:bg-foreground/90",
  [SuccessCriterionPriority.Should]:
    "border-border text-foreground hover:bg-accent border",
  [SuccessCriterionPriority.Nice]:
    "text-muted-foreground hover:bg-accent hover:text-foreground",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A criterion's priority as a compact pill that opens a menu of the three priorities. */
function PriorityPill({ position, value, onValueChange }: PriorityPillProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Criterion ${position} priority: ${SUCCESS_CRITERION_PRIORITY_LABELS[value]}`}
          className={cn(
            "mt-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            PRIORITY_PILL_CLASSES[value],
          )}
        >
          {SUCCESS_CRITERION_PRIORITY_LABELS[value]}
          <CaretDown aria-hidden weight="bold" className="size-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const priority = SUCCESS_CRITERION_PRIORITIES.find(
              (entry) => entry === next,
            );
            if (priority !== undefined) onValueChange(priority);
          }}
        >
          {SUCCESS_CRITERION_PRIORITIES.map((priority) => (
            <DropdownMenuRadioItem
              key={priority}
              value={priority}
              className="cursor-pointer"
            >
              {SUCCESS_CRITERION_PRIORITY_LABELS[priority]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// The number gives way to a grip on hover, and only the grip starts a drag, so
// selecting text never moves the row; Alt+↑/↓ is the keyboard path.
/** One numbered, draggable criterion on a single line: its text, its priority pill, and a hover-revealed remove. */
function CriterionRow({
  criterion,
  position,
  onChange,
  onMove,
  onRemove,
}: CriterionRowProps) {
  const dragControls = useDragControls();
  const isCounterVisible =
    criterion.text.length >= COUNTER_VISIBLE_FROM_CHARACTERS;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!event.altKey) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <Reorder.Item
      as="li"
      value={criterion}
      dragListener={false}
      dragControls={dragControls}
      className="group bg-background relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-start gap-2 rounded-md py-1"
    >
      <span className="relative flex h-8 items-center justify-center">
        <span className="text-muted-foreground font-mono text-xs tabular-nums group-hover:invisible">
          {position}
        </span>
        <button
          type="button"
          aria-label={`Drag criterion ${position}`}
          className="text-muted-foreground hover:text-foreground invisible absolute inset-0 flex cursor-grab touch-none items-center justify-center group-hover:visible active:cursor-grabbing"
          onPointerDown={(event) => dragControls.start(event)}
        >
          <DotsSixVertical aria-hidden weight="bold" className="size-4" />
        </button>
      </span>
      <div className="flex min-w-0 flex-col">
        <Textarea
          aria-label={`Criterion ${position}`}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          rows={1}
          maxLength={SUCCESS_CRITERION_TEXT_MAX_CHARS}
          placeholder="Describe an outcome the code shows…"
          value={criterion.text}
          className="min-h-8 resize-none rounded-none border-0 bg-transparent px-0 py-1.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
          onKeyDown={handleKeyDown}
          onChange={(event) =>
            onChange({ ...criterion, text: event.target.value })
          }
        />
        {isCounterVisible ? (
          <span className="text-muted-foreground font-mono text-xs tabular-nums">
            {criterion.text.length}/{SUCCESS_CRITERION_TEXT_MAX_CHARS}
          </span>
        ) : null}
      </div>
      <PriorityPill
        position={position}
        value={criterion.priority}
        onValueChange={(priority) => onChange({ ...criterion, priority })}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove criterion ${position}`}
        className="text-muted-foreground hover:text-foreground cursor-pointer opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onRemove}
      >
        <X aria-hidden />
      </Button>
    </Reorder.Item>
  );
}

// Text left in the composer is added on blur too, so moving on without Enter loses nothing.
/** The always-open last row: type a criterion and press Enter to add it, with the count against the cap. */
function CriterionComposer({ count, onAdd }: CriterionComposerProps) {
  const [text, setText] = useState("");
  const isAtCap = count >= SUCCESS_CRITERIA_MAX;

  const commit = () => {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;
    onAdd(trimmed);
    setText("");
  };

  return (
    <div className="border-border grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-start gap-2 border-t pt-2">
      <span className="text-muted-foreground flex h-8 items-center justify-center">
        <Plus aria-hidden className="size-4" />
      </span>
      <Input
        aria-label="Add a criterion"
        maxLength={SUCCESS_CRITERION_TEXT_MAX_CHARS}
        disabled={isAtCap}
        placeholder={
          isAtCap
            ? `${SUCCESS_CRITERIA_MAX} criteria at most`
            : "Add a criterion, e.g. “Adds rate limiting to the login route”"
        }
        value={text}
        className="h-8 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          commit();
        }}
      />
      <span className="text-muted-foreground col-span-2 flex h-8 items-center justify-end pr-2 text-xs tabular-nums">
        {count} / {SUCCESS_CRITERIA_MAX}
      </span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Judged in this order and shown to the candidate in it; none at all is allowed,
// and a row cleared to blank is dropped on save.
/** A code assessment's success criteria as a one-line-per-criterion list, each editable, draggable, reprioritisable and removable, with an Enter-to-add composer up to the cap. */
export function AssessmentCriteriaStep({
  criteria,
  onChange,
}: AssessmentCriteriaStepProps) {
  return (
    <div className="flex flex-col gap-1">
      {criteria.length === 0 ? null : (
        <Reorder.Group
          as="ol"
          axis="y"
          values={[...criteria]}
          onReorder={onChange}
          className="flex flex-col"
        >
          {criteria.map((criterion, index) => (
            <CriterionRow
              key={criterion.key}
              criterion={criterion}
              position={index + 1}
              onChange={(next) =>
                onChange(
                  criteria.map((entry) =>
                    entry.key === next.key ? next : entry,
                  ),
                )
              }
              onMove={(offset) =>
                onChange(swapArrayItems({ items: criteria, index, offset }))
              }
              onRemove={() =>
                onChange(
                  criteria.filter((entry) => entry.key !== criterion.key),
                )
              }
            />
          ))}
        </Reorder.Group>
      )}
      <CriterionComposer
        count={criteria.length}
        onAdd={(text) =>
          onChange([
            ...criteria,
            createSuccessCriterionDraft({
              text,
              priority: SuccessCriterionPriority.Must,
            }),
          ])
        }
      />
    </div>
  );
}
