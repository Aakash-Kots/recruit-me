"use client";

import {
  Code,
  CodeBlock,
  type Icon,
  ListBullets,
  ListNumbers,
  MarkdownLogo,
  Plus,
  Quotes,
  TextB,
  TextHTwo,
  TextItalic,
} from "@phosphor-icons/react";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useEffectEvent, useRef, useState } from "react";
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
import { Textarea } from "@/shadcn-components/textarea";
import { Toggle } from "@/shadcn-components/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefBodyEditorProps = {
  body: string;
  isBusy: boolean;
  onChange: (body: string) => void;
};

/** One toolbar button: how it shows as on, and what pressing it does. */
type BodyFormat = {
  label: string;
  icon: Icon;
  isActive: (editor: Editor) => boolean;
  apply: (editor: Editor) => void;
};

type BodyPlaceholderInput = {
  editor: Editor;
  node: ProseMirrorNode;
  pos: number;
};

type RichBodyEditorProps = BriefBodyEditorProps & {
  onEditMarkdown: () => void;
};

type BodyToolbarProps = {
  editor: Editor | null;
  onEditMarkdown: () => void;
};

type MissingSectionChipsProps = {
  body: string;
  isBusy: boolean;
  onAddSection: (definition: BriefSectionDefinition) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_BODY_PLACEHOLDER =
  "Say what the candidate should build, or ask Copilot to draft it.";

const BODY_FORMATS: readonly BodyFormat[] = [
  {
    label: "Section heading",
    icon: TextHTwo,
    isActive: (editor) => editor.isActive("heading", { level: 2 }),
    apply: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: "Bold",
    icon: TextB,
    isActive: (editor) => editor.isActive("bold"),
    apply: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    label: "Italic",
    icon: TextItalic,
    isActive: (editor) => editor.isActive("italic"),
    apply: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    label: "Bulleted list",
    icon: ListBullets,
    isActive: (editor) => editor.isActive("bulletList"),
    apply: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    label: "Numbered list",
    icon: ListNumbers,
    isActive: (editor) => editor.isActive("orderedList"),
    apply: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    label: "Inline code",
    icon: Code,
    isActive: (editor) => editor.isActive("code"),
    apply: (editor) => editor.chain().focus().toggleCode().run(),
  },
  {
    label: "Code block",
    icon: CodeBlock,
    isActive: (editor) => editor.isActive("codeBlock"),
    apply: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    label: "Quote",
    icon: Quotes,
    isActive: (editor) => editor.isActive("blockquote"),
    apply: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The empty line under a canonical heading carries that section's prompt, so the
// guidance sits exactly where the author is about to write.
/** The placeholder an empty top-level paragraph shows. */
function describeEmptyBlock({ editor, node, pos }: BodyPlaceholderInput): string {
  if (node.type.name !== "paragraph") return "";
  if (editor.isEmpty) return EMPTY_BODY_PLACEHOLDER;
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

/** Formatting buttons above the editor, and the switch to raw Markdown. */
function BodyToolbar({ editor, onEditMarkdown }: BodyToolbarProps) {
  const activeFormats = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      BODY_FORMATS.map((format) => current !== null && format.isActive(current)),
  });

  return (
    <div className="border-border bg-background flex items-center gap-0.5 border-b px-1.5 py-1">
      {BODY_FORMATS.map((format, index) => (
        <Toggle
          key={format.label}
          size="sm"
          aria-label={format.label}
          title={format.label}
          pressed={activeFormats?.[index] ?? false}
          disabled={editor === null || !editor.isEditable}
          className="cursor-pointer"
          onPressedChange={() => {
            if (editor !== null) format.apply(editor);
          }}
        >
          <format.icon aria-hidden className="size-4" />
        </Toggle>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground ml-auto cursor-pointer"
        onClick={onEditMarkdown}
      >
        <MarkdownLogo aria-hidden />
        Markdown
      </Button>
    </div>
  );
}

/** Ghost chips for the canonical sections the body lacks, each explaining itself on hover. */
function MissingSectionChips({ body, isBusy, onAddSection }: MissingSectionChipsProps) {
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
              disabled={isBusy}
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

// Uncontrolled underneath: the editor owns its document and reports Markdown out.
// A body that changes from elsewhere, such as a copilot edit, is loaded back in.
/** The body as formatted text, capped in height so the page around it stays put. */
function RichBodyEditor({ body, isBusy, onChange, onEditMarkdown }: RichBodyEditorProps) {
  const lastEmittedRef = useRef(body);
  const editor = useEditor({
    immediatelyRender: false,
    editable: !isBusy,
    content: body,
    contentType: "markdown",
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        underline: false,
        link: { openOnClick: false },
      }),
      TableKit,
      Markdown,
      Placeholder.configure({ placeholder: describeEmptyBlock, showOnlyCurrent: false }),
    ],
    editorProps: {
      attributes: {
        "aria-label": "Brief body",
        class:
          "flex min-h-44 flex-col gap-3 text-sm outline-none [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h2]:text-base [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2:not(:first-child)]:mt-3 [&_h3]:font-semibold [&_hr]:border-border [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:w-full [&_table]:border-collapse [&_td]:border-b [&_td]:px-2 [&_td]:py-1 [&_th]:border-b [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5 [&_.is-empty]:before:pointer-events-none [&_.is-empty]:before:float-left [&_.is-empty]:before:h-0 [&_.is-empty]:before:text-muted-foreground/70 [&_.is-empty]:before:content-[attr(data-placeholder)]",
      },
    },
  });

  const onEditorUpdate = useEffectEvent((markdown: string) => {
    lastEmittedRef.current = markdown;
    onChange(markdown);
  });

  useEffect(() => {
    if (editor === null) return;
    const handleUpdate = () => onEditorUpdate(editor.getMarkdown().trimEnd());
    editor.on("update", handleUpdate);
    return () => {
      editor.off("update", handleUpdate);
    };
  }, [editor]);

  useEffect(() => {
    if (editor === null || body === lastEmittedRef.current) return;
    lastEmittedRef.current = body;
    editor.commands.setContent(body, { contentType: "markdown", emitUpdate: false });
  }, [editor, body]);

  useEffect(() => {
    editor?.setEditable(!isBusy);
  }, [editor, isBusy]);

  return (
    <div className="flex flex-col gap-3">
      <div className="border-border focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border transition-[box-shadow] focus-within:ring-[3px]">
        <BodyToolbar editor={editor} onEditMarkdown={onEditMarkdown} />
        <div
          className="max-h-[28rem] cursor-text overflow-y-auto px-4 py-3"
          onClick={() => editor?.chain().focus().run()}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
      <MissingSectionChips
        body={body}
        isBusy={isBusy}
        onAddSection={(definition) => {
          if (editor !== null) addSectionToEditor(editor, body, definition);
        }}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The body is stored as Markdown either way, which is what the copilot edits and
// the candidate's repository README is written from.
/** Writes a brief body as formatted text, or as raw Markdown. */
export function BriefBodyEditor({ body, isBusy, onChange }: BriefBodyEditorProps) {
  const [isMarkdown, setIsMarkdown] = useState(false);

  if (!isMarkdown) {
    return (
      <RichBodyEditor
        body={body}
        isBusy={isBusy}
        onChange={onChange}
        onEditMarkdown={() => setIsMarkdown(true)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label="Brief body in Markdown"
        value={body}
        maxLength={ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS}
        disabled={isBusy}
        className="max-h-[28rem] min-h-48 overflow-y-auto font-mono text-sm"
        onChange={(event) => onChange(event.target.value)}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground cursor-pointer self-end"
        onClick={() => setIsMarkdown(false)}
      >
        <TextB aria-hidden />
        Back to formatted
      </Button>
    </div>
  );
}
