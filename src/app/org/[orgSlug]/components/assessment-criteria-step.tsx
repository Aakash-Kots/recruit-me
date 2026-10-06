"use client";

import {
  CaretDown,
  CircleNotch,
  DotsSixVertical,
  Plus,
  Sparkle,
  Warning,
  X,
} from "@phosphor-icons/react";
import { Reorder, useDragControls } from "motion/react";
import { type KeyboardEvent, useState } from "react";
import { suggestSuccessCriteriaAction } from "@/app/org/[orgSlug]/actions";
import {
  CODE_TASK_TYPE_POLICIES,
  SUCCESS_CRITERIA_STARTERS,
} from "@/lib/constants/code-task-types";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  SUCCESS_CRITERIA_MAX,
  SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED_CODE,
  SUCCESS_CRITERION_PRIORITIES,
  SUCCESS_CRITERION_PRIORITY_LABELS,
  SUCCESS_CRITERION_TEXT_MAX_CHARS,
} from "@/lib/constants/success-criteria";
import type { CodeTaskType } from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { createSuccessCriterionDraft } from "@/lib/helpers/assessments/create-success-criterion-draft";
import { pickCriterionLintHint } from "@/lib/helpers/assessments/pick-criterion-lint-hint";
import { cn } from "@/lib/helpers/common/cn";
import { swapArrayItems } from "@/lib/helpers/common/swap-array-items";
import type {
  CodeTaskReference,
  RoleAssessmentSuccessCriterion,
} from "@/lib/schemas";
import type {
  AssessmentSetupBriefDraft,
  CriterionLintHint,
  StoredCriterionLintFlag,
  SuccessCriterionDraft,
} from "@/lib/types/assessments";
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
  organizationId: string;
  roleId: string;
  title: string;
  brief: AssessmentSetupBriefDraft;
  /** The task type, resolved so a legacy null reads as General; picks the starters. */
  codeTaskType: CodeTaskType;
  /** The grader reference, which Suggest is told never to give away. */
  codeTaskReference: CodeTaskReference | null;
  criteria: readonly SuccessCriterionDraft[];
  /** The criteria as they would save, with blank rows dropped; what Suggest sends. */
  successCriteria: RoleAssessmentSuccessCriterion[];
  onChange: (next: SuccessCriterionDraft[]) => void;
};

type StarterChipsProps = {
  codeTaskType: CodeTaskType;
  /** The starters not already in the list. */
  starters: readonly RoleAssessmentSuccessCriterion[];
  isFull: boolean;
  onAdd: (starter: RoleAssessmentSuccessCriterion) => void;
};

type CriterionRowProps = {
  criterion: SuccessCriterionDraft;
  position: number;
  hint: CriterionLintHint | null;
  onChange: (next: SuccessCriterionDraft) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
};

type CriterionHintProps = {
  hint: CriterionLintHint;
  onUseRewrite: (rewrite: string) => void;
};

type SuggestButtonProps = {
  isAtCap: boolean;
  isBriefBlank: boolean;
  isSuggesting: boolean;
  onClick: () => void;
};

type SuggestionTrayState = {
  suggestions: RoleAssessmentSuccessCriterion[];
  /** Suggestions were asked for and none came back. */
  isEmptyResult: boolean;
};

type SuggestionTrayProps = SuggestionTrayState & {
  freeSlots: number;
  onAdd: (index: number) => void;
  onAddAll: () => void;
  onDismiss: () => void;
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

const SUGGEST_FAILURE_MESSAGE = "Couldn't suggest criteria. Try again.";

// Weight falls with priority: Must is filled, Should outlined, Nice to have bare.
const PRIORITY_TONE_CLASSES: Readonly<
  Record<SuccessCriterionPriority, string>
> = {
  [SuccessCriterionPriority.Must]: "bg-foreground text-background",
  [SuccessCriterionPriority.Should]: "border-border text-foreground border",
  [SuccessCriterionPriority.Nice]: "text-muted-foreground",
};

// Only the editable pill reacts to hover; the tray's read-only one stays still.
const PRIORITY_HOVER_CLASSES: Readonly<
  Record<SuccessCriterionPriority, string>
> = {
  [SuccessCriterionPriority.Must]: "hover:bg-foreground/90",
  [SuccessCriterionPriority.Should]: "hover:bg-accent",
  [SuccessCriterionPriority.Nice]: "hover:bg-accent hover:text-foreground",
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
            PRIORITY_TONE_CLASSES[value],
            PRIORITY_HOVER_CLASSES[value],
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

// Advisory only: a hint never blocks Continue or publish.
/** The muted line under a weak criterion, with the model's rewrite when it offered one. */
function CriterionHint({ hint, onUseRewrite }: CriterionHintProps) {
  return (
    <p className="text-muted-foreground flex items-start gap-1.5 pb-1 text-xs">
      <Warning aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>
        {hint.message}
        {hint.rewrite === null ? null : (
          <>
            {" "}
            <span className="text-foreground">“{hint.rewrite}”</span>{" "}
            <button
              type="button"
              className="text-primary cursor-pointer font-medium underline-offset-2 hover:underline"
              onClick={() => {
                if (hint.rewrite !== null) onUseRewrite(hint.rewrite);
              }}
            >
              Use rewrite
            </button>
          </>
        )}
      </span>
    </p>
  );
}

// The number gives way to a grip on hover, and only the grip starts a drag, so
// selecting text never moves the row; Alt+↑/↓ is the keyboard path.
/** One numbered, draggable criterion on a single line: its text, its priority pill, and a hover-revealed remove. */
function CriterionRow({
  criterion,
  position,
  hint,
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
        {hint === null ? null : (
          <CriterionHint
            hint={hint}
            onUseRewrite={(rewrite) =>
              onChange({ ...criterion, text: rewrite })
            }
          />
        )}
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

// At the cap there is no room for more, so the same call only checks the list.
/** The Suggest criteria button, with why it is disabled when the brief is still blank. */
function SuggestButton({
  isAtCap,
  isBriefBlank,
  isSuggesting,
  onClick,
}: SuggestButtonProps) {
  const idleLabel = isAtCap ? "Check criteria" : "Suggest criteria";

  return (
    <div className="flex items-center gap-2 pb-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={isBriefBlank || isSuggesting}
        className="-ml-2.5 cursor-pointer"
        onClick={onClick}
      >
        {isSuggesting ? (
          <CircleNotch aria-hidden className="motion-safe:animate-spin" />
        ) : (
          <Sparkle aria-hidden />
        )}
        {isSuggesting ? "Suggesting…" : idleLabel}
      </Button>
      {isBriefBlank ? (
        <span className="text-muted-foreground text-xs">
          Write the brief first
        </span>
      ) : null}
    </div>
  );
}

/** One-click criteria that suit the task type, each gone once it is in the list. */
function StarterChips({
  codeTaskType,
  starters,
  isFull,
  onAdd,
}: StarterChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-2">
      <span className="text-muted-foreground text-xs">
        Common for {CODE_TASK_TYPE_POLICIES[codeTaskType].label.toLowerCase()}:
      </span>
      {starters.map((starter) => (
        <Button
          key={starter.text}
          type="button"
          variant="outline"
          size="xs"
          disabled={isFull}
          className="cursor-pointer"
          onClick={() => onAdd(starter)}
        >
          <Plus aria-hidden />
          {starter.text}
        </Button>
      ))}
    </div>
  );
}

/** The suggestions a Suggest returned, each addable on its own or all at once up to the cap. */
function SuggestionTray({
  suggestions,
  isEmptyResult,
  freeSlots,
  onAdd,
  onAddAll,
  onDismiss,
}: SuggestionTrayProps) {
  const isFull = freeSlots === 0;

  return (
    <section
      aria-label="Suggested criteria"
      className="border-border bg-muted/40 mt-2 flex flex-col gap-1 rounded-xl border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <Sparkle aria-hidden className="size-3.5" />
          Suggested from the brief
        </span>
        <div className="flex items-center gap-1">
          {suggestions.length === 0 ? null : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={isFull}
              className="cursor-pointer"
              onClick={onAddAll}
            >
              Add all
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Dismiss suggestions"
            className="text-muted-foreground hover:text-foreground cursor-pointer"
            onClick={onDismiss}
          >
            <X aria-hidden />
          </Button>
        </div>
      </div>
      {isEmptyResult ? (
        <p className="text-muted-foreground text-sm">
          No suggestions: the brief already reads as covered.
        </p>
      ) : (
        <ul className="flex flex-col">
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.text}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-2 py-1"
            >
              <span className="py-1 text-sm">{suggestion.text}</span>
              <span
                className={cn(
                  "mt-1 inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
                  PRIORITY_TONE_CLASSES[suggestion.priority],
                )}
              >
                {SUCCESS_CRITERION_PRIORITY_LABELS[suggestion.priority]}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Add “${suggestion.text}”`}
                disabled={isFull}
                className="cursor-pointer"
                onClick={() => onAdd(index)}
              >
                <Plus aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Judged in this order and shown to the candidate in it; none at all is allowed,
// and a row cleared to blank is dropped on save. Suggestions and flags are local
// and never stored: a suggestion only becomes a criterion when it is added.
/** A code assessment's success criteria as a one-line-per-criterion list, each editable, draggable, reprioritisable and removable, with an Enter-to-add composer up to the cap, lint hints, and Suggest. */
export function AssessmentCriteriaStep({
  organizationId,
  roleId,
  title,
  brief,
  codeTaskType,
  codeTaskReference,
  criteria,
  successCriteria,
  onChange,
}: AssessmentCriteriaStepProps) {
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tray, setTray] = useState<SuggestionTrayState | null>(null);
  const [modelFlags, setModelFlags] = useState<
    ReadonlyMap<string, StoredCriterionLintFlag>
  >(new Map());
  const freeSlots = Math.max(0, SUCCESS_CRITERIA_MAX - criteria.length);
  const starters = SUCCESS_CRITERIA_STARTERS[codeTaskType].filter(
    (starter) => !criteria.some((draft) => draft.text.trim() === starter.text),
  );

  // Flags come back by place in the list that was sent, so each is pinned to
  // that row's key and the text it had, and goes stale once the row changes.
  async function handleSuggest() {
    const sentDrafts = criteria.filter((draft) => draft.text.trim() !== "");
    const isAskingForSuggestions =
      successCriteria.length < SUCCESS_CRITERIA_MAX;

    setIsSuggesting(true);
    setErrorMessage(null);
    try {
      const result = await suggestSuccessCriteriaAction({
        organizationId,
        roleId,
        title,
        body: brief.body,
        stackTags: [...brief.stackTags],
        criteria: successCriteria,
        codeTaskType,
        codeTaskReference,
      });
      if (!result.ok) {
        setErrorMessage(
          result.error.code === SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED_CODE
            ? result.error.message
            : SUGGEST_FAILURE_MESSAGE,
        );
        return;
      }

      setModelFlags(
        new Map(
          result.data.flags.flatMap((flag) => {
            const draft = sentDrafts[flag.index];
            return draft === undefined
              ? []
              : [[draft.key, { flag, sentText: draft.text }] as const];
          }),
        ),
      );
      const { suggestions } = result.data;
      setTray(
        suggestions.length === 0 && !isAskingForSuggestions
          ? null
          : { suggestions, isEmptyResult: suggestions.length === 0 },
      );
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsSuggesting(false);
    }
  }

  function addSuggestions(added: readonly RoleAssessmentSuccessCriterion[]) {
    if (tray === null) return;
    onChange([
      ...criteria,
      ...added.map((suggestion) => createSuccessCriterionDraft(suggestion)),
    ]);
    const remaining = tray.suggestions.filter(
      (suggestion) => !added.includes(suggestion),
    );
    setTray(
      remaining.length === 0
        ? null
        : { suggestions: remaining, isEmptyResult: false },
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <SuggestButton
        isAtCap={criteria.length >= SUCCESS_CRITERIA_MAX}
        isBriefBlank={brief.body.trim() === ""}
        isSuggesting={isSuggesting}
        onClick={() => void handleSuggest()}
      />
      {errorMessage === null ? null : (
        <p
          role="alert"
          className="text-status-red flex items-start gap-1.5 pb-1 text-xs"
        >
          <Warning aria-hidden className="mt-px size-3.5 shrink-0" />
          {errorMessage}
        </p>
      )}
      {starters.length === 0 ? null : (
        <StarterChips
          codeTaskType={codeTaskType}
          starters={starters}
          isFull={freeSlots === 0}
          onAdd={(starter) =>
            onChange([...criteria, createSuccessCriterionDraft(starter)])
          }
        />
      )}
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
              hint={pickCriterionLintHint({
                text: criterion.text,
                modelFlag: modelFlags.get(criterion.key) ?? null,
              })}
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
      {tray === null ? null : (
        <SuggestionTray
          suggestions={tray.suggestions}
          isEmptyResult={tray.isEmptyResult}
          freeSlots={freeSlots}
          onAdd={(index) => {
            const suggestion = tray.suggestions[index];
            if (suggestion !== undefined && freeSlots > 0)
              addSuggestions([suggestion]);
          }}
          onAddAll={() => addSuggestions(tray.suggestions.slice(0, freeSlots))}
          onDismiss={() => setTray(null)}
        />
      )}
    </div>
  );
}
