"use client";

import { CheckCircle, Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { checkTemplateRepository } from "@/app/org/[orgSlug]/actions";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { BriefRepositorySource } from "@/lib/enums/assessments";
import type { TemplateRepositoryCheck } from "@/lib/types/assessments";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TemplateRepositoryFieldProps = {
  organizationId: string;
  /** The saved-or-checked repository, or "" for a blank one. */
  value: string;
  /** Why the task needs starting code, which hides the blank option; null when blank is fine. */
  requiredReason: string | null;
  onChange: (value: string) => void;
};

type RepositorySourceOption = {
  source: BriefRepositorySource;
  label: string;
  description: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REPOSITORY_SOURCE_OPTIONS: readonly RepositorySourceOption[] = [
  {
    source: BriefRepositorySource.Blank,
    label: "A blank repository",
    description: "The brief becomes its README.",
  },
  {
    source: BriefRepositorySource.Template,
    label: "A template repository",
    description: "Starter code the GitHub App can see.",
  },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only a name GitHub has confirmed reaches the draft, in GitHub's own casing, so
// autosave never sends a half-typed repository to be rejected every second.
/** Chooses what each candidate's private repository starts from. */
export function TemplateRepositoryField({
  organizationId,
  value,
  requiredReason,
  onChange,
}: TemplateRepositoryFieldProps) {
  const [pickedSource, setSource] = useState(
    value === "" ? BriefRepositorySource.Blank : BriefRepositorySource.Template,
  );
  const source =
    requiredReason === null ? pickedSource : BriefRepositorySource.Template;
  const [typed, setTyped] = useState(value);
  const [check, setCheck] = useState<TemplateRepositoryCheck | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleSourceChange(next: BriefRepositorySource) {
    setSource(next);
    setErrorMessage(null);
    if (next === BriefRepositorySource.Blank) {
      setCheck(null);
      onChange("");
      return;
    }
    if (typed.trim() !== "") void handleCheck();
  }

  async function handleCheck() {
    const templateRepositoryFullName = typed.trim();
    if (templateRepositoryFullName === "") {
      setCheck(null);
      setErrorMessage(null);
      onChange("");
      return;
    }
    if (templateRepositoryFullName === value && check !== null) return;

    setIsChecking(true);
    setErrorMessage(null);
    try {
      const result = await checkTemplateRepository({
        organizationId,
        templateRepositoryFullName,
      });
      if (!result.ok) {
        setCheck(null);
        setErrorMessage(result.error.message);
        return;
      }
      setCheck(result.data);
      setTyped(result.data.fullName);
      onChange(result.data.fullName);
    } catch {
      setCheck(null);
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-medium">Candidates start from</span>
      {requiredReason === null ? null : (
        <p className="text-muted-foreground text-xs">{requiredReason}</p>
      )}
      <RadioGroup
        value={source}
        className="grid gap-2 sm:grid-cols-2"
        onValueChange={(next) => {
          const option = REPOSITORY_SOURCE_OPTIONS.find(
            (candidate) => candidate.source === next,
          );
          if (option !== undefined) handleSourceChange(option.source);
        }}
      >
        {REPOSITORY_SOURCE_OPTIONS.filter(
          (option) =>
            requiredReason === null ||
            option.source === BriefRepositorySource.Template,
        ).map((option) => (
          <Label
            key={option.source}
            htmlFor={`brief-repository-${option.source}`}
            className="border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 font-normal"
          >
            <RadioGroupItem
              id={`brief-repository-${option.source}`}
              value={option.source}
              className="mt-0.5 cursor-pointer"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{option.label}</span>
              <span className="text-muted-foreground text-xs">
                {option.description}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>

      {source === BriefRepositorySource.Blank ? null : (
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label="Template repository"
            value={typed}
            placeholder="acme/take-home-template"
            className="font-mono text-sm"
            onChange={(event) => setTyped(event.target.value)}
            onBlur={() => void handleCheck()}
          />

          {isChecking ? (
            <span
              role="status"
              className="text-muted-foreground font-mono text-xs"
            >
              Checking with GitHub…
            </span>
          ) : null}

          {check === null ? null : (
            <span className="flex items-center gap-1.5 font-mono text-xs">
              <CheckCircle aria-hidden className="text-status-green size-3.5" />
              <span className="text-muted-foreground">
                {check.fullName} · {check.isPrivate ? "private" : "public"} ·{" "}
                {check.defaultBranch}
              </span>
            </span>
          )}

          {errorMessage === null ? null : (
            <p
              role="alert"
              className="text-status-red flex items-start gap-1.5 text-xs"
            >
              <Warning aria-hidden className="mt-px size-3.5 shrink-0" />
              {errorMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
