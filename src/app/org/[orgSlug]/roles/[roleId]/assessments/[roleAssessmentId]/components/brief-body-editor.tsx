"use client";

import { Plus } from "@phosphor-icons/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { MarkdownField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/markdown-field";
import {
  ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS,
  ASSESSMENT_BRIEF_SECTIONS,
} from "@/lib/constants/assessments";
import { findBriefSectionDefinition } from "@/lib/helpers/assessments/find-brief-section-definition";
import { insertBriefSection } from "@/lib/helpers/assessments/insert-brief-section";
import { joinBriefSections } from "@/lib/helpers/assessments/join-brief-sections";
import { splitBriefSections } from "@/lib/helpers/assessments/split-brief-sections";
import type { BriefSectionDefinition } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefBodyEditorProps = {
  body: string;
  onChange: (body: string) => void;
};

type BodyPlaceholderInput = {
  editor: Editor;
  node: ProseMirrorNode;
  pos: number;
};

type MissingSectionChipsProps = {
  body: string;
  onAddSection: (definition: BriefSectionDefinition) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_BODY_PLACEHOLDER =
  "Say what the candidate should build, or ask Copilot to draft it.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The empty line under a canonical heading carries that section's prompt, so the
// guidance sits exactly where the author is about to write.
/** The placeholder an empty top-level paragraph shows. */
function describeEmptyBlock({ editor, pos }: BodyPlaceholderInput): string {
  const resolved = editor.state.doc.resolve(pos);
  if (resolved.depth !== 0) return "";
  const previous = editor.state.doc.maybeChild(resolved.index() - 1);
  if (previous?.type.name !== "heading" || previous.attrs.level !== 2) return "";
  return findBriefSectionDefinition(previous.textContent)?.placeholder ?? "";
}

// The section arrives as Markdown so it lands where the canonical order puts it;
// the empty line beneath it is then added in the editor to take the cursor.
/** Add a missing canonical section to the editor and put the cursor under it. */
function addSectionToEditor(
  editor: Editor,
  body: string,
  definition: BriefSectionDefinition,
): void {
  const next = joinBriefSections(
    insertBriefSection({ blocks: splitBriefSections(body), section: definition.section }),
  );
  editor.commands.setContent(next, { contentType: "markdown", emitUpdate: false });

  const { doc } = editor.state;
  const headingIndex = Array.from({ length: doc.childCount }, (_, index) =>
    doc.child(index),
  ).findIndex(
    (child) =>
      child.type.name === "heading" &&
      findBriefSectionDefinition(child.textContent)?.section === definition.section,
  );
  if (headingIndex === -1) return;

  const afterHeading = doc.resolve(0).posAtIndex(headingIndex + 1);
  editor
    .chain()
    .insertContentAt(afterHeading, { type: "paragraph" })
    .setTextSelection(afterHeading + 1)
    .focus()
    .scrollIntoView()
    .run();
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Ghost chips for the canonical sections the body lacks, each explaining itself on hover. */
function MissingSectionChips({ body, onAddSection }: MissingSectionChipsProps) {
  const blocks = splitBriefSections(body);
  const missing = ASSESSMENT_BRIEF_SECTIONS.filter(
    (definition) => !blocks.some((block) => block.section === definition.section),
  );
  if (missing.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {missing.map((definition) => (
        <Tooltip key={definition.section}>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-muted-foreground cursor-pointer rounded-full border-dashed font-normal"
              onClick={() => onAddSection(definition)}
            >
              <Plus aria-hidden />
              {definition.heading}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{definition.tip}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The body is stored as Markdown, which is what the copilot edits and the
// candidate's repository README is written from.
/** Writes a brief body, offering the canonical sections it still lacks. */
export function BriefBodyEditor({ body, onChange }: BriefBodyEditorProps) {
  return (
    <MarkdownField
      value={body}
      onChange={onChange}
      ariaLabel="Brief body"
      placeholder={EMPTY_BODY_PLACEHOLDER}
      maxLength={ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS}
      describeEmptyBlock={describeEmptyBlock}
      renderBelowEditor={(editor) => (
        <MissingSectionChips
          body={body}
          onAddSection={(definition) => {
            if (editor !== null) addSectionToEditor(editor, body, definition);
          }}
        />
      )}
    />
  );
}
