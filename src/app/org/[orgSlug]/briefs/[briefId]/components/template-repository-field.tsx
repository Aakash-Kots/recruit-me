"use client";

import { CheckCircle, Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { checkBriefTemplateRepository } from "@/app/org/[orgSlug]/actions";
import { ASSESSMENT_BRIEF_CONNECTION_ERROR_MESSAGE } from "@/lib/constants/assessments";
import type { TemplateRepositoryCheck } from "@/lib/types/assessments";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TemplateRepositoryFieldProps = {
  organizationId: string;
  value: string;
  isBusy: boolean;
  onChange: (value: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Checked on blur rather than on every keystroke: each check is a real request
// against the workspace's installation, and a half-typed name is always wrong.
/** Names the repository assessments are generated from, and proves it works. */
export function TemplateRepositoryField({
  organizationId,
  value,
  isBusy,
  onChange,
}: TemplateRepositoryFieldProps) {
  const [checkedValue, setCheckedValue] = useState(value);
  const [check, setCheck] = useState<TemplateRepositoryCheck | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleBlur() {
    const templateRepositoryFullName = value.trim();
    if (templateRepositoryFullName === "") {
      setCheck(null);
      setErrorMessage(null);
      setCheckedValue("");
      return;
    }
    if (templateRepositoryFullName === checkedValue) return;

    setIsChecking(true);
    setErrorMessage(null);

    try {
      const result = await checkBriefTemplateRepository({
        organizationId,
        templateRepositoryFullName,
      });
      setCheckedValue(templateRepositoryFullName);
      if (!result.ok) {
        setCheck(null);
        setErrorMessage(result.error.message);
        return;
      }

      // GitHub's own casing is written back, because that is the spelling the
      // repository has to be generated from later.
      setCheck(result.data);
      setCheckedValue(result.data.fullName);
      onChange(result.data.fullName);
    } catch {
      setCheck(null);
      setErrorMessage(ASSESSMENT_BRIEF_CONNECTION_ERROR_MESSAGE);
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="brief-template">Template repository</Label>
      <p className="text-muted-foreground text-xs text-pretty">
        Optional. Each candidate gets a private repository generated from this
        one. It must be a template repository the GitHub App can see.
      </p>
      <Input
        id="brief-template"
        value={value}
        placeholder="acme/take-home-template"
        disabled={isBusy}
        className="font-mono text-sm"
        onChange={(event) => onChange(event.target.value)}
        onBlur={handleBlur}
      />

      {isChecking ? (
        <span role="status" className="text-muted-foreground font-mono text-xs">
          Checking with GitHub…
        </span>
      ) : null}

      {check === null ? null : (
        <span className="flex items-center gap-1.5 font-mono text-xs">
          <CheckCircle aria-hidden className="text-status-green size-3.5" />
          <span className="text-muted-foreground">
            {check.fullName} · template · {check.isPrivate ? "private" : "public"}{" "}
            · {check.defaultBranch}
          </span>
        </span>
      )}

      {errorMessage === null ? null : (
        <p role="alert" className="text-status-red flex items-start gap-1.5 text-xs">
          <Warning aria-hidden className="mt-px size-3.5 shrink-0" />
          {errorMessage}
        </p>
      )}
    </div>
  );
}
