"use client";

import { Info, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { StackTagField } from "@/app/org/[orgSlug]/briefs/[briefId]/components/stack-tag-field";
import { TemplateRepositoryField } from "@/app/org/[orgSlug]/briefs/[briefId]/components/template-repository-field";
import {
  ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS,
  ASSESSMENT_BRIEF_EDITOR_NOTES,
  ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefEditorProps = {
  organizationId: string;
  detail: AssessmentBriefDetail;
};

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
  const [stackTags, setStackTags] = useState(detail.brief.stackTags);
  const [templateRepositoryFullName, setTemplateRepositoryFullName] = useState(
    detail.brief.templateRepositoryFullName ?? "",
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSave() {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await saveWorkspaceBrief({
      organizationId,
      briefId: detail.brief.id,
      title,
      body,
      expectedHours: Number(expectedHours),
      deadlineDays: Number(deadlineDays),
      stackTags,
      templateRepositoryFullName:
        templateRepositoryFullName.trim() === ""
          ? null
          : templateRepositoryFullName.trim(),
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    router.refresh();
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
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
            className="min-h-80 font-mono"
            onChange={(event) => setBody(event.target.value)}
          />
        </div>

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

        <StackTagField tags={stackTags} isBusy={isBusy} onChange={setStackTags} />

        <TemplateRepositoryField
          organizationId={organizationId}
          value={templateRepositoryFullName}
          isBusy={isBusy}
          onChange={setTemplateRepositoryFullName}
        />

        {detail.brief.firstIssuedAt === null ? null : (
          <Alert>
            <Info />
            <AlertDescription>
              This brief has been issued. Saving creates version{" "}
              {detail.brief.version + 1}; assessments already sent keep version{" "}
              {detail.brief.version}.
            </AlertDescription>
          </Alert>
        )}

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          disabled={isBusy || title.trim() === ""}
          className="w-fit cursor-pointer"
          onClick={handleSave}
        >
          {isBusy ? "Saving…" : "Save brief"}
        </Button>
      </CardContent>
    </Card>
  );
}
