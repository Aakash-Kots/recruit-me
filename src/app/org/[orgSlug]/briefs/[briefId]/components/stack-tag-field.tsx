"use client";

import { X } from "@phosphor-icons/react";
import { useState } from "react";
import {
  ASSESSMENT_BRIEF_MAX_STACK_TAGS,
  ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import { Badge } from "@/shadcn-components/badge";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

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

/** Collects the stack a brief is written against, one tag at a time. */
export function StackTagField({ tags, isBusy, onChange }: StackTagFieldProps) {
  const [draft, setDraft] = useState("");

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    // Enter would otherwise submit the form around this field rather than
    // adding the tag that was just typed.
    event.preventDefault();

    const tag = draft.trim();
    if (tag === "" || tags.includes(tag)) return;
    if (tags.length >= ASSESSMENT_BRIEF_MAX_STACK_TAGS) return;

    onChange([...tags, tag]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="brief-stack-tag">Stack</Label>
      <Input
        id="brief-stack-tag"
        value={draft}
        maxLength={ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS}
        placeholder="TypeScript, then Enter"
        disabled={isBusy || tags.length >= ASSESSMENT_BRIEF_MAX_STACK_TAGS}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      {tags.length === 0 ? null : (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <Badge
              key={tag}
              variant="outline"
              className="border-border text-muted-foreground h-5.5 gap-1 rounded-full pr-1 pl-2 text-xs font-medium"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                disabled={isBusy}
                className="hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex size-4 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed"
                onClick={() =>
                  onChange(tags.filter((candidate) => candidate !== tag))
                }
              >
                <X aria-hidden className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
