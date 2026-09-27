"use client";

import { X } from "@phosphor-icons/react";
import { useState } from "react";
import {
  ASSESSMENT_BRIEF_MAX_STACK_TAGS,
  ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StackTagFieldProps = {
  tags: string[];
  isBusy: boolean;
  onChange: (tags: string[]) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Enter, a comma and leaving the field all commit what was typed, so a tag is
// never silently dropped; a tag already listed in any casing is not added twice.
/** Collects the stack a brief is written against as inline chips. */
export function StackTagField({ tags, isBusy, onChange }: StackTagFieldProps) {
  const [draft, setDraft] = useState("");
  const isFull = tags.length >= ASSESSMENT_BRIEF_MAX_STACK_TAGS;

  function commitDraft() {
    const tag = draft.trim();
    setDraft("");
    if (tag === "" || isFull) return;
    if (tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) return;
    onChange([...tags, tag]);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && draft === "" && tags.length > 0) {
      onChange(tags.slice(0, -1));
      return;
    }
    if (event.key !== "Enter" && event.key !== ",") return;
    event.preventDefault();
    commitDraft();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <Badge
          key={tag}
          variant="outline"
          className="border-border text-muted-foreground h-6 gap-1 rounded-full pr-1 pl-2.5 text-xs font-medium"
        >
          {tag}
          <button
            type="button"
            aria-label={`Remove ${tag}`}
            disabled={isBusy}
            className="hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex size-4 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed"
            onClick={() => onChange(tags.filter((candidate) => candidate !== tag))}
          >
            <X aria-hidden className="size-3" />
          </button>
        </Badge>
      ))}

      {isFull ? null : (
        <input
          aria-label="Add a stack tag"
          value={draft}
          maxLength={ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS}
          placeholder={tags.length === 0 ? "Add the stack, e.g. TypeScript" : "Add"}
          disabled={isBusy}
          className="placeholder:text-muted-foreground/70 h-6 min-w-24 flex-1 bg-transparent text-xs outline-none"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commitDraft}
        />
      )}
    </div>
  );
}
