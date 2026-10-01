"use client";

import {
  Code,
  CodeBlock,
  type Icon,
  ListBullets,
  ListNumbers,
  MarkdownLogo,
  Quotes,
  TextB,
  TextHTwo,
  TextItalic,
} from "@phosphor-icons/react";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  type Editor,
  EditorContent,
  useEditor,
  useEditorState,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { Button } from "@/shadcn-components/button";
import { Textarea } from "@/shadcn-components/textarea";
import { Toggle } from "@/shadcn-components/toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** An empty paragraph the editor asks a placeholder for. */
type EmptyBlockInput = {
  editor: Editor;
  node: ProseMirrorNode;
  pos: number;
};

type MarkdownFieldProps = {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  /** Shown while the whole field is empty. */
  placeholder: string;
  maxLength: number;
  /** A prompt for an empty paragraph once the field has content; omit for none. */
  describeEmptyBlock?: (input: EmptyBlockInput) => string;
  /** Rendered under the formatted editor, handed the editor to insert into. */
  renderBelowEditor?: (editor: Editor | null) => ReactNode;
};

/** One toolbar button: how it shows as on, and what pressing it does. */
type BodyFormat = {
  label: string;
  icon: Icon;
  isActive: (editor: Editor) => boolean;
  apply: (editor: Editor) => void;
};

type RichMarkdownEditorProps = MarkdownFieldProps & {
  onEditMarkdown: () => void;
};

type FormatToolbarProps = {
  editor: Editor | null;
  onEditMarkdown: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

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
/* Sub-components */
// /////////////////////////////////////////////

/** Formatting buttons above the editor, and the switch to raw Markdown. */
function FormatToolbar({ editor, onEditMarkdown }: FormatToolbarProps) {
  const activeFormats = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      BODY_FORMATS.map(
        (format) => current !== null && format.isActive(current),
      ),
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

// Uncontrolled underneath: the editor owns its document and reports Markdown out.
// A value that changes from elsewhere, such as a copilot edit, is loaded back in.
/** The value as formatted text, capped in height so the page around it stays put. */
function RichMarkdownEditor({
  value,
  onChange,
  ariaLabel,
  placeholder,
  describeEmptyBlock,
  renderBelowEditor,
  onEditMarkdown,
}: RichMarkdownEditorProps) {
  const lastEmittedRef = useRef(value);
  const editor = useEditor({
    immediatelyRender: false,
    content: value,
    contentType: "markdown",
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        underline: false,
        link: { openOnClick: false },
      }),
      TableKit,
      Markdown,
      Placeholder.configure({
        placeholder: (input) => {
          if (input.node.type.name !== "paragraph") return "";
          return input.editor.isEmpty
            ? placeholder
            : (describeEmptyBlock?.(input) ?? "");
        },
        showOnlyCurrent: false,
      }),
    ],
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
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
    if (editor === null || value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    editor.commands.setContent(value, {
      contentType: "markdown",
      emitUpdate: false,
    });
  }, [editor, value]);

  return (
    <div className="flex flex-col gap-3">
      <div className="border-border focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border transition-[box-shadow] focus-within:ring-[3px]">
        <FormatToolbar editor={editor} onEditMarkdown={onEditMarkdown} />
        <div
          className="max-h-[28rem] cursor-text overflow-y-auto px-4 py-3"
          onClick={() => editor?.chain().focus().run()}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
      {renderBelowEditor?.(editor)}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The value is stored as Markdown either way, which is what the copilot edits and
// what the candidate's side renders.
/** Writes Markdown as formatted text, or as raw Markdown. */
export function MarkdownField(props: MarkdownFieldProps) {
  const { value, onChange, ariaLabel, maxLength } = props;
  const [isMarkdown, setIsMarkdown] = useState(false);

  if (!isMarkdown) {
    return (
      <RichMarkdownEditor
        {...props}
        onEditMarkdown={() => setIsMarkdown(true)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label={`${ariaLabel} in Markdown`}
        value={value}
        maxLength={maxLength}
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
