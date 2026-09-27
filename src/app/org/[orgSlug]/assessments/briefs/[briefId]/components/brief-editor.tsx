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
  ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { hasUnsavedBriefChanges } from "@/lib/helpers/assessments/has-unsaved-brief-changes";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";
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

type BriefEditorFooterProps = {
  errorMessage: string | null;
  hasUnsavedChanges: boolean;
  isBusy: boolean;
  isSaveable: boolean;
  onSave: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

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

// How a brief is given out (format, time, environment, evals) is set by each
// role that hosts it, so the brief itself is content only.
/** Writes a brief's prose, its stack, and the repository it starts from. */
export function BriefEditor({ organizationId, detail }: BriefEditorProps) {
  const router = useRouter();
  const [title, setTitle] = useState(detail.brief.title);
  const [body, setBody] = useState(detail.body);
  const [stackTags, setStackTags] = useState(detail.brief.stackTags);
  const [templateRepositoryFullName, setTemplateRepositoryFullName] = useState(
    detail.brief.templateRepositoryFullName ?? "",
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const draft: BriefEditorDraft = {
    title,
    body,
    stackTags,
    templateRepositoryFullName,
  };
  const hasUnsavedChanges = hasUnsavedBriefChanges({ saved: detail, draft });

  async function handleSave() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspaceBrief({
        organizationId,
        briefId: detail.brief.id,
        title,
        body,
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
