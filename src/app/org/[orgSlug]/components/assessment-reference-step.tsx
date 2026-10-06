"use client";

import { LockKey, Plus, Trash } from "@phosphor-icons/react";
import { type ReactNode, useId, useState } from "react";
import {
  CODE_TASK_MAX_BUGS,
  CODE_TASK_TYPE_POLICIES,
} from "@/lib/constants/code-task-types";
import { CodeTaskType } from "@/lib/enums/assessments";
import { createEmptyCodeTaskReference } from "@/lib/helpers/assessments/create-empty-code-task-reference";
import { cn } from "@/lib/helpers/common/cn";
import type { CodeTaskBug, CodeTaskReference } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentReferenceStepProps = {
  /** The assessment's task type, resolved so a legacy null reads as General. */
  codeTaskType: CodeTaskType;
  /** Whether the type is fixed, as it is once the assessment exists. */
  isTypeLocked: boolean;
  /** The reference written so far; null before any of it is. */
  value: CodeTaskReference | null;
  onChange: (next: CodeTaskReference) => void;
};

type ReferenceTextFieldProps = {
  label: string;
  /** A line under the label saying what to write; null for none. */
  hint: string | null;
  value: string;
  placeholder: string;
  /** A command, set in monospace and marked optional. */
  isCommand: boolean;
  isMultiline: boolean;
  onChange: (next: string) => void;
};

type ReferenceListFieldProps = {
  label: string;
  hint: string;
  items: readonly string[];
  placeholder: string;
  onChange: (next: string[]) => void;
};

type ReferenceFieldsProps<Reference extends CodeTaskReference> = {
  value: Reference;
  onChange: (next: Reference) => void;
};

type BugFixReference = Extract<
  CodeTaskReference,
  { type: CodeTaskType.BugFix }
>;
type RefactorReference = Extract<
  CodeTaskReference,
  { type: CodeTaskType.Refactor }
>;
type PerformanceReference = Extract<
  CodeTaskReference,
  { type: CodeTaskType.Performance }
>;
type ExtendCodebaseReference = Extract<
  CodeTaskReference,
  { type: CodeTaskType.ExtendCodebase }
>;
type GreenfieldReference = Extract<
  CodeTaskReference,
  { type: CodeTaskType.Greenfield }
>;

type BugCardProps = {
  bug: CodeTaskBug;
  position: number;
  canRemove: boolean;
  onChange: (next: CodeTaskBug) => void;
  onRemove: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_BUG: CodeTaskBug = {
  symptom: "",
  rootCause: "",
  location: "",
  reproCommand: "",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ReferenceTextField({
  label,
  hint,
  value,
  placeholder,
  isCommand,
  isMultiline,
  onChange,
}: ReferenceTextFieldProps) {
  const id = useId();
  const fieldClassName = cn(isCommand && "font-mono text-sm");

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="flex items-baseline gap-1.5">
        {label}
        {isCommand ? (
          <span className="text-muted-foreground text-xs font-normal">
            Optional, not run yet
          </span>
        ) : null}
      </Label>
      {hint === null ? null : (
        <p className="text-muted-foreground text-xs text-pretty">{hint}</p>
      )}
      {isMultiline ? (
        <Textarea
          id={id}
          value={value}
          placeholder={placeholder}
          className={fieldClassName}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          className={fieldClassName}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

// The text is kept as typed, so a new blank line survives until it is filled;
// only non-blank lines reach the reference.
function ReferenceListField({
  label,
  hint,
  items,
  placeholder,
  onChange,
}: ReferenceListFieldProps) {
  const id = useId();
  const [text, setText] = useState(items.join("\n"));

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <p className="text-muted-foreground text-xs text-pretty">{hint}</p>
      <Textarea
        id={id}
        value={text}
        placeholder={placeholder}
        onChange={(event) => {
          setText(event.target.value);
          onChange(
            event.target.value
              .split("\n")
              .map((line) => line.trim())
              .filter((line) => line !== ""),
          );
        }}
      />
    </div>
  );
}

function BugCard({
  bug,
  position,
  canRemove,
  onChange,
  onRemove,
}: BugCardProps) {
  return (
    <div className="border-border flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Bug {position}</span>
        {canRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={onRemove}
          >
            <Trash aria-hidden />
            Remove
          </Button>
        ) : null}
      </div>
      <ReferenceTextField
        label="Symptom"
        hint="What goes wrong, as a user or the brief would report it."
        value={bug.symptom}
        placeholder="Totals are off by a cent when a discount applies"
        isCommand={false}
        isMultiline
        onChange={(symptom) => onChange({ ...bug, symptom })}
      />
      <ReferenceTextField
        label="Root cause"
        hint="Why it happens. A different fix that removes this still counts."
        value={bug.rootCause}
        placeholder="The discount is rounded before tax instead of after"
        isCommand={false}
        isMultiline
        onChange={(rootCause) => onChange({ ...bug, rootCause })}
      />
      <ReferenceTextField
        label="Location"
        hint={null}
        value={bug.location}
        placeholder="src/cart/total.ts, applyDiscount"
        isCommand={false}
        isMultiline={false}
        onChange={(location) => onChange({ ...bug, location })}
      />
      <ReferenceTextField
        label="Reproduce with"
        hint={null}
        value={bug.reproCommand}
        placeholder="bun test cart/total"
        isCommand
        isMultiline={false}
        onChange={(reproCommand) => onChange({ ...bug, reproCommand })}
      />
    </div>
  );
}

function BugFixFields({
  value,
  onChange,
}: ReferenceFieldsProps<BugFixReference>) {
  const bugs = value.bugs.length === 0 ? [EMPTY_BUG] : value.bugs;

  return (
    <div className="flex flex-col gap-3">
      {bugs.map((bug, index) => (
        <BugCard
          key={index}
          bug={bug}
          position={index + 1}
          canRemove={bugs.length > 1}
          onChange={(next) =>
            onChange({
              ...value,
              bugs: bugs.map((current, at) => (at === index ? next : current)),
            })
          }
          onRemove={() =>
            onChange({ ...value, bugs: bugs.filter((_, at) => at !== index) })
          }
        />
      ))}
      {bugs.length < CODE_TASK_MAX_BUGS ? (
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer self-start"
          onClick={() => onChange({ ...value, bugs: [...bugs, EMPTY_BUG] })}
        >
          <Plus aria-hidden />
          Add a bug
        </Button>
      ) : null}
    </div>
  );
}

function RefactorFields({
  value,
  onChange,
}: ReferenceFieldsProps<RefactorReference>) {
  return (
    <div className="flex flex-col gap-4">
      <ReferenceTextField
        label="Behaviour to preserve"
        hint="What must work exactly as before."
        value={value.preserve}
        placeholder="The public API of OrderService and every existing test"
        isCommand={false}
        isMultiline
        onChange={(preserve) => onChange({ ...value, preserve })}
      />
      <ReferenceTextField
        label="What to improve"
        hint="The problem with the code as it stands."
        value={value.smell}
        placeholder="Pricing rules are copied into three handlers"
        isCommand={false}
        isMultiline
        onChange={(smell) => onChange({ ...value, smell })}
      />
      <ReferenceTextField
        label="Tests"
        hint={null}
        value={value.testCommand}
        placeholder="bun test"
        isCommand
        isMultiline={false}
        onChange={(testCommand) => onChange({ ...value, testCommand })}
      />
    </div>
  );
}

function PerformanceFields({
  value,
  onChange,
}: ReferenceFieldsProps<PerformanceReference>) {
  return (
    <div className="flex flex-col gap-4">
      <ReferenceTextField
        label="Metric"
        hint="What is measured."
        value={value.metric}
        placeholder="p95 latency of GET /search"
        isCommand={false}
        isMultiline={false}
        onChange={(metric) => onChange({ ...value, metric })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <ReferenceTextField
          label="Baseline"
          hint={null}
          value={value.baseline}
          placeholder="900 ms"
          isCommand={false}
          isMultiline={false}
          onChange={(baseline) => onChange({ ...value, baseline })}
        />
        <ReferenceTextField
          label="Target"
          hint={null}
          value={value.target}
          placeholder="Under 200 ms"
          isCommand={false}
          isMultiline={false}
          onChange={(target) => onChange({ ...value, target })}
        />
      </div>
      <ReferenceTextField
        label="Benchmark"
        hint={null}
        value={value.benchmarkCommand}
        placeholder="bun run bench:search"
        isCommand
        isMultiline={false}
        onChange={(benchmarkCommand) =>
          onChange({ ...value, benchmarkCommand })
        }
      />
    </div>
  );
}

function ExtendCodebaseFields({
  value,
  onChange,
}: ReferenceFieldsProps<ExtendCodebaseReference>) {
  return (
    <div className="flex flex-col gap-4">
      <ReferenceTextField
        label="Conventions to follow"
        hint="The patterns a good change fits into."
        value={value.conventions}
        placeholder="Handlers stay thin and call a service; services throw typed errors"
        isCommand={false}
        isMultiline
        onChange={(conventions) => onChange({ ...value, conventions })}
      />
      <ReferenceListField
        label="Where the change should land"
        hint="One file or module per line."
        items={value.expectedAreas}
        placeholder={"src/routes/orders.ts\nsrc/services/orders/"}
        onChange={(expectedAreas) => onChange({ ...value, expectedAreas })}
      />
    </div>
  );
}

function GreenfieldFields({
  value,
  onChange,
}: ReferenceFieldsProps<GreenfieldReference>) {
  return (
    <ReferenceListField
      label="Design points to look for"
      hint="One per line: the choices a strong submission makes."
      items={value.designPoints}
      placeholder={
        "Validates input at the boundary\nKeeps storage behind an interface"
      }
      onChange={(designPoints) => onChange({ ...value, designPoints })}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The reference step of setting up a coding task: the grader's private answer key for its type. */
export function AssessmentReferenceStep({
  codeTaskType,
  isTypeLocked,
  value,
  onChange,
}: AssessmentReferenceStepProps) {
  const reference = value ?? createEmptyCodeTaskReference(codeTaskType);
  if (reference === null) return null;

  let fields: ReactNode;
  switch (reference.type) {
    case CodeTaskType.BugFix:
      fields = <BugFixFields value={reference} onChange={onChange} />;
      break;
    case CodeTaskType.Refactor:
      fields = <RefactorFields value={reference} onChange={onChange} />;
      break;
    case CodeTaskType.Performance:
      fields = <PerformanceFields value={reference} onChange={onChange} />;
      break;
    case CodeTaskType.ExtendCodebase:
      fields = <ExtendCodebaseFields value={reference} onChange={onChange} />;
      break;
    case CodeTaskType.Greenfield:
      fields = <GreenfieldFields value={reference} onChange={onChange} />;
      break;
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="flex items-center gap-2 text-base font-medium">
          <LockKey aria-hidden className="text-muted-foreground size-4" />
          For the grader only. The candidate never sees this.
        </h3>
        <p className="text-muted-foreground text-sm text-pretty">
          The reviewer uses this to know where to look; the candidate&apos;s
          code is still the evidence. Keep it out of the brief and the success
          criteria.
        </p>
        <p className="text-muted-foreground text-xs">
          Task type: {CODE_TASK_TYPE_POLICIES[codeTaskType].label}
          {isTypeLocked ? ", fixed once created" : ""}
        </p>
      </div>
      {fields}
    </section>
  );
}
