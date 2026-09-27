"use client";

import { useCallback } from "react";
import { CopilotFocusChips } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-chips";
import { CopilotMentionPicker } from "@/app/org/[orgSlug]/copilot/components/copilot-mention-picker";
import { useCopilotMentions } from "@/hooks/use-copilot-mentions";
import { useCopilotShortcut } from "@/hooks/use-copilot-shortcut";
import { COPILOT_MESSAGE_MAX_CHARS } from "@/lib/constants/copilot";
import {
  NestedActionMode,
  NestedActionSubmitKey,
} from "@/lib/enums/nested-action-textbox";
import type { CopilotEntity } from "@/lib/schemas";
import { NestedActionTextbox } from "@/shared-components/nested-action-textbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotComposerProps = {
  organizationId: string;
  /** Named by the @ picker when nothing matches. */
  workspaceName: string;
  /** Held by the session, so an action card's Ask again can fill it. */
  draft: string;
  onDraftChange: (draft: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  focus: readonly CopilotEntity[];
  onAddFocus: (entity: CopilotEntity) => void;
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
/** The prompt box: the textarea, pinned chips beneath it, and Send that becomes Stop mid-turn. */
export function CopilotComposer({
  organizationId,
  workspaceName,
  draft,
  onDraftChange,
  textareaRef,
  focus,
  onAddFocus,
  onRemoveFocus,
  isTurnActive,
  isDisabled,
  onSend,
  onCancel,
}: CopilotComposerProps) {
  useCopilotShortcut(
    useCallback(() => textareaRef.current?.focus(), [textareaRef]),
  );
  const mentions = useCopilotMentions({
    organizationId,
    draft,
    onDraftChange,
    textareaRef,
    focus,
    onAddFocus,
  });

  const canSend = !isTurnActive && !isDisabled && draft.trim().length > 0;

  function submitDraft(): void {
    if (!canSend) return;
    onSend(draft);
    onDraftChange("");
  }

  // Held open mid-turn so Stop stays reachable after the recruiter clicks away.
  return (
    <CopilotMentionPicker
      control={mentions.picker}
      workspaceName={workspaceName}
    >
      <NestedActionTextbox
        placeholder="Ask Copilot… type @ to pin a candidate, role, assessment or brief"
        value={draft}
        onChange={mentions.onTextareaChange}
        onSelect={mentions.onTextareaSelect}
        interceptKeyDown={mentions.onTextareaKeyDown}
        textareaRef={textareaRef}
        submitKey={NestedActionSubmitKey.Enter}
        action={
          isTurnActive
            ? {
                mode: NestedActionMode.Stop,
                label: "Stop answering",
                onStop: onCancel,
              }
            : {
                mode: NestedActionMode.Send,
                label: "Send message",
                canSend,
                onSend: submitDraft,
              }
        }
        maxLength={COPILOT_MESSAGE_MAX_CHARS}
        maxHeight={192}
        isDisabled={isDisabled}
        isHeldOpen={isTurnActive}
        cargoSlot={
          focus.length > 0 ? (
            <CopilotFocusChips entities={focus} onRemove={onRemoveFocus} />
          ) : null
        }
      />
    </CopilotMentionPicker>
  );
}
