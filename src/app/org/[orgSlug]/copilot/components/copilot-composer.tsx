"use client";

import { useCallback, useRef, useState } from "react";
import { PaperPlaneRight, Stop } from "@phosphor-icons/react";
import { CopilotFocusChips } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-chips";
import { useCopilotShortcut } from "@/hooks/use-copilot-shortcut";
import { COPILOT_MESSAGE_MAX_CHARS } from "@/lib/constants/copilot";
import type { CopilotEntity } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotComposerProps = {
  focus: readonly CopilotEntity[];
  onRemoveFocus: (entity: CopilotEntity) => void;
  isTurnActive: boolean;
  /** True when the socket has given up, so nothing typed could be sent. */
  isDisabled: boolean;
  onSend: (text: string) => void;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Owns the page's Cmd/Ctrl+J: on the copilot page the shortcut focuses this
// textarea, while the sidebar card's copy of it navigates here from elsewhere.
/** The prompt box: pinned chips, the textarea, and Send that becomes Stop mid-turn. */
export function CopilotComposer({
  focus,
  onRemoveFocus,
  isTurnActive,
  isDisabled,
  onSend,
  onCancel,
}: CopilotComposerProps) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useCopilotShortcut(
    useCallback(() => textareaRef.current?.focus(), []),
  );

  const canSend = !isTurnActive && !isDisabled && draft.trim().length > 0;

  function submitDraft(): void {
    if (!canSend) return;
    onSend(draft);
    setDraft("");
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitDraft();
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3 shadow-sm">
      <CopilotFocusChips entities={focus} onRemove={onRemoveFocus} />
      <div className="flex items-end gap-2">
        <Textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isDisabled}
          maxLength={COPILOT_MESSAGE_MAX_CHARS}
          placeholder="Ask about your candidates, assessments, or roles…"
          className="max-h-40 min-h-11 resize-none border-0 shadow-none focus-visible:ring-0"
        />
        {isTurnActive ? (
          <Button
            variant="secondary"
            size="icon"
            aria-label="Stop answering"
            className="cursor-pointer"
            onClick={onCancel}
          >
            <Stop weight="fill" />
          </Button>
        ) : (
          <Button
            size="icon"
            aria-label="Send message"
            className="cursor-pointer"
            disabled={!canSend}
            onClick={submitDraft}
          >
            <PaperPlaneRight weight="fill" />
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Copilot reads this workspace&apos;s records only. It never scores, ranks,
        or compares candidates.
      </p>
    </div>
  );
}
