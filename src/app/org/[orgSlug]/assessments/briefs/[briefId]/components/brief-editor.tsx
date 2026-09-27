"use client";

import { Info, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { StackTagField } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/template-repository-field";
import {
  ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS,
  ASSESSMENT_BRIEF_EDITOR_NOTES,
  ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS,
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
  ASSESSMENT_MAX_START_WINDOW_HOURS,
  ASSESSMENT_MIN_START_WINDOW_HOURS,
  ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_TIME_LIMIT_PRESETS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import {
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { hasUnsavedBriefChanges } from "@/lib/helpers/assessments/has-unsaved-brief-changes";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toTimedBriefFields } from "@/lib/helpers/assessments/to-timed-brief-fields";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import { Textarea } from "@/shadcn-components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { AlertBanner } from "@/shared-components/alert-banner";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefEditorProps = {
  organizationId: string;
  detail: AssessmentBriefDetail;
};

type EnvironmentFieldProps = {
  value: AssessmentEnvironment;
  isBusy: boolean;
  onChange: (environment: AssessmentEnvironment) => void;
};

type FormatFieldProps = {
  value: AssessmentFormat;
  isBusy: boolean;
  onChange: (format: AssessmentFormat) => void;
};

type TimeLimitFieldProps = {
  timeLimitMinutes: string;
  startWindowHours: string;
  isBusy: boolean;
  onTimeLimitChange: (timeLimitMinutes: string) => void;
  onStartWindowChange: (startWindowHours: string) => void;
};

type EnvironmentOption = {
  environment: AssessmentEnvironment;
  description: string;
};

type BriefEditorFooterProps = {
  errorMessage: string | null;
  hasUnsavedChanges: boolean;
  isBusy: boolean;
  isSaveable: boolean;
  onSave: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FORMAT_DESCRIPTIONS: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]:
    "Candidates work over several days and submit when they're done.",
  [AssessmentFormat.Timed]:
    "The clock starts when the candidate presses Start and can't be paused. Their last pushed commit is collected when time runs out.",
};

const ENVIRONMENT_OPTIONS: readonly EnvironmentOption[] = [
  {
    environment: AssessmentEnvironment.Local,
    description:
      "The candidate clones the repository and works in their usual editor.",
  },
  {
    environment: AssessmentEnvironment.Workbench,
    description:
      "The candidate works in a sandbox in the browser and connects their own Claude subscription to it.",
  },
  {
    environment: AssessmentEnvironment.OwnHarness,
    description:
      "The candidate works on their own machine and installs a hook that pushes their activity here as they go.",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Pinned onto each assessment at issue, like the environment below it.
function FormatField({ value, isBusy, onChange }: FormatFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Format</Label>
      <ToggleGroup
        type="single"
        variant="outline"
        aria-label="Format"
        value={value}
        disabled={isBusy}
        // Radix reports "" when the pressed item is pressed again; one format
        // is always chosen, so that clears nothing.
        onValueChange={(selected) => {
          if (selected !== "") onChange(toAssessmentFormat(selected));
        }}
        className="w-fit"
      >
        {Object.values(AssessmentFormat).map((format) => (
          <ToggleGroupItem
            key={format}
            value={format}
            className="cursor-pointer px-4"
          >
            {ASSESSMENT_FORMAT_LABELS[format]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-muted-foreground text-xs text-pretty">
        {FORMAT_DESCRIPTIONS[value]}
      </p>
    </div>
  );
}

function TimeLimitField({
  timeLimitMinutes,
  startWindowHours,
  isBusy,
  onTimeLimitChange,
  onStartWindowChange,
}: TimeLimitFieldProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="brief-time-limit">Time limit (minutes)</Label>
        <div className="flex flex-wrap gap-1.5">
          {ASSESSMENT_TIMED_TIME_LIMIT_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={
                Number(timeLimitMinutes) === preset ? "secondary" : "outline"
              }
              disabled={isBusy}
              className="cursor-pointer"
              onClick={() => onTimeLimitChange(String(preset))}
            >
              {preset} min
            </Button>
          ))}
        </div>
        <Input
          id="brief-time-limit"
          type="number"
          inputMode="numeric"
          value={timeLimitMinutes}
          min={ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES}
          max={ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES}
          disabled={isBusy}
          onChange={(event) => onTimeLimitChange(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="brief-start-window">
          Start window (hours, optional)
        </Label>
        <p className="text-muted-foreground text-xs text-pretty">
          How long they have to press Start after accepting. Leave empty to use
          the invitation&apos;s expiry. Never less than an hour.
        </p>
        <Input
          id="brief-start-window"
          type="number"
          inputMode="numeric"
          value={startWindowHours}
          min={ASSESSMENT_MIN_START_WINDOW_HOURS}
          max={ASSESSMENT_MAX_START_WINDOW_HOURS}
          disabled={isBusy}
          onChange={(event) => onStartWindowChange(event.target.value)}
        />
      </div>
    </div>
  );
}

// The choice is pinned onto each assessment when it is issued, so changing it
// here only affects assessments sent from now on.
function EnvironmentField({ value, isBusy, onChange }: EnvironmentFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Where candidates work</Label>
      <RadioGroup
        value={value}
        disabled={isBusy}
        className="grid gap-2 sm:grid-cols-2"
        onValueChange={(selected) => onChange(toAssessmentEnvironment(selected))}
      >
        {ENVIRONMENT_OPTIONS.map((option) => (
          <Label
            key={option.environment}
            htmlFor={`brief-environment-${option.environment}`}
            className="border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex cursor-pointer items-start gap-2.5 rounded-md border p-3 font-normal"
          >
            <RadioGroupItem
              id={`brief-environment-${option.environment}`}
              value={option.environment}
              className="mt-0.5 cursor-pointer"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                {ASSESSMENT_ENVIRONMENT_LABELS[option.environment]}
              </span>
              <span className="text-muted-foreground text-xs text-pretty">
                {option.description}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

function BriefEditorFooter({
  errorMessage,
  hasUnsavedChanges,
  isBusy,
  isSaveable,
  onSave,
}: BriefEditorFooterProps) {
  return (
    <ListBoxFooter>
      {errorMessage === null ? null : (
        <div className="w-full">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      )}

      <div className="ml-auto flex items-center gap-3">
        {hasUnsavedChanges ? (
          <span role="status" className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="bg-status-amber size-1.5 rounded-full"
            />
            Unsaved changes
          </span>
        ) : null}
        <Button
          type="button"
          size="sm"
          disabled={isBusy || !isSaveable}
          className="cursor-pointer"
          onClick={onSave}
        >
          {isBusy ? "Saving…" : "Save brief"}
        </Button>
      </div>
    </ListBoxFooter>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Writes a brief's prose, its expectations, and the repository it starts from. */
export function BriefEditor({ organizationId, detail }: BriefEditorProps) {
  const router = useRouter();
  const [title, setTitle] = useState(detail.brief.title);
  const [body, setBody] = useState(detail.body);
  const [expectedHours, setExpectedHours] = useState(
    String(detail.brief.expectedHours),
  );
  const [deadlineDays, setDeadlineDays] = useState(
    String(detail.brief.deadlineDays),
  );
  const [environment, setEnvironment] = useState(detail.brief.environment);
  const [format, setFormat] = useState(detail.brief.format);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(
    detail.brief.timeLimitMinutes === null
      ? ""
      : String(detail.brief.timeLimitMinutes),
  );
  const [startWindowHours, setStartWindowHours] = useState(
    detail.brief.startWindowHours === null
      ? ""
      : String(detail.brief.startWindowHours),
  );
  const [stackTags, setStackTags] = useState(detail.brief.stackTags);
  const [templateRepositoryFullName, setTemplateRepositoryFullName] = useState(
    detail.brief.templateRepositoryFullName ?? "",
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const draft: BriefEditorDraft = {
    title,
    body,
    expectedHours,
    deadlineDays,
    environment,
    format,
    timeLimitMinutes,
    startWindowHours,
    stackTags,
    templateRepositoryFullName,
  };
  const hasUnsavedChanges = hasUnsavedBriefChanges({ saved: detail, draft });
  const isTimed = format === AssessmentFormat.Timed;

  function handleFormatChange(next: AssessmentFormat) {
    setFormat(next);
    if (next === AssessmentFormat.Timed && timeLimitMinutes.trim() === "") {
      setTimeLimitMinutes(String(ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES));
    }
  }

  async function handleSave() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspaceBrief({
        organizationId,
        briefId: detail.brief.id,
        title,
        body,
        expectedHours: Number(expectedHours),
        deadlineDays: Number(deadlineDays),
        environment,
        format,
        ...toTimedBriefFields(draft),
        stackTags,
        templateRepositoryFullName:
          templateRepositoryFullName.trim() === ""
            ? null
            : templateRepositoryFullName.trim(),
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Brief" />

      <div className="flex flex-col gap-5 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="brief-title">Title</Label>
          <Input
            id="brief-title"
            value={title}
            maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
            disabled={isBusy}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="brief-body">Brief</Label>
          {ASSESSMENT_BRIEF_EDITOR_NOTES.map((note) => (
            <p key={note} className="text-muted-foreground text-xs text-pretty">
              {note}
            </p>
          ))}
          <Textarea
            id="brief-body"
            value={body}
            maxLength={ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS}
            placeholder="What to build, what is out of scope, and what to submit. Markdown."
            disabled={isBusy}
            className="min-h-80 font-mono text-sm"
            onChange={(event) => setBody(event.target.value)}
          />
        </div>

        <FormatField
          value={format}
          isBusy={isBusy}
          onChange={handleFormatChange}
        />

        {isTimed ? (
          <TimeLimitField
            timeLimitMinutes={timeLimitMinutes}
            startWindowHours={startWindowHours}
            isBusy={isBusy}
            onTimeLimitChange={setTimeLimitMinutes}
            onStartWindowChange={setStartWindowHours}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="brief-hours">Expected hours</Label>
              <Input
                id="brief-hours"
                type="number"
                inputMode="numeric"
                value={expectedHours}
                min={ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS}
                max={ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS}
                disabled={isBusy}
                onChange={(event) => setExpectedHours(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="brief-days">Days to submit</Label>
              <Input
                id="brief-days"
                type="number"
                inputMode="numeric"
                value={deadlineDays}
                min={ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS}
                max={ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS}
                disabled={isBusy}
                onChange={(event) => setDeadlineDays(event.target.value)}
              />
            </div>
          </div>
        )}

        <EnvironmentField
          value={environment}
          isBusy={isBusy}
          onChange={setEnvironment}
        />

        <StackTagField tags={stackTags} isBusy={isBusy} onChange={setStackTags} />

        <TemplateRepositoryField
          organizationId={organizationId}
          value={templateRepositoryFullName}
          isBusy={isBusy}
          onChange={setTemplateRepositoryFullName}
        />

        {detail.brief.firstIssuedAt === null ? null : (
          <AlertBanner tone={StatusTone.Gray} icon={Info}>
            This brief has been issued. Saving makes it version{" "}
            {detail.brief.version + 1}; assessments already sent stay marked as
            version {detail.brief.version} but read the new text.
          </AlertBanner>
        )}
      </div>

      <BriefEditorFooter
        errorMessage={errorMessage}
        hasUnsavedChanges={hasUnsavedChanges}
        isBusy={isBusy}
        isSaveable={title.trim() !== ""}
        onSave={handleSave}
      />
    </ListBox>
  );
}
