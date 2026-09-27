"use client";

import { useState } from "react";
import { useCopilotMentionSearch } from "@/hooks/use-copilot-mention-search";
import { COPILOT_FOCUS_MAX_REFS } from "@/lib/constants/copilot";
import {
  findCopilotMentionQuery,
  removeCopilotMentionQuery,
} from "@/lib/helpers/copilot/find-copilot-mention-query";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import type { CopilotEntity } from "@/lib/schemas";
import type {
  CopilotMentionGroup,
  CopilotMentionQuery,
  CopilotMentionsHandle,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCopilotMentionsInput = {
  organizationId: string;
  draft: string;
  onDraftChange: (draft: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** The entities already pinned, which the picker leaves out. */
  focus: readonly CopilotEntity[];
  onAddFocus: (entity: CopilotEntity) => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The open inline mention is derived from the draft and caret on every render, never
// stored, so a draft replaced from outside (a send, Ask again) cannot leave it stale.
// Escape remembers the `@` it closed, so that mention stays closed until the caret
// leaves it; a new `@` elsewhere opens the picker again.
/** The @ picker's state for the composer: the `@query` being typed, the highlight, and picks. */
export function useCopilotMentions({
  organizationId,
  draft,
  onDraftChange,
  textareaRef,
  focus,
  onAddFocus,
}: UseCopilotMentionsInput): CopilotMentionsHandle {
  const search = useCopilotMentionSearch({ organizationId });
  const [caret, setCaret] = useState(0);
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);

  const canMention = focus.length < COPILOT_FOCUS_MAX_REFS;
  const inline = findInlineMention(draft, caret);

  const pinnedKeys = new Set(focus.map(toCopilotEntityKey));
  const groups: CopilotMentionGroup[] = search.groups
    .map((group) => ({
      ...group,
      matches: group.matches.filter(
        (entity) => !pinnedKeys.has(toCopilotEntityKey(entity)),
      ),
    }))
    .filter((group) => group.matches.length > 0);
  const options = groups.flatMap((group) => group.matches);
  const activeEntity =
    options.find((entity) => toCopilotEntityKey(entity) === highlightedKey) ??
    options[0] ??
    null;

  // Spaces are allowed in a query ("@Priya Sh"), so a sentence that merely began
  // with `@` would hold the picker open; once a spaced query matches nothing, it closes.
  const isOpen =
    inline !== null &&
    !(inline.query.includes(" ") && options.length === 0 && !search.isPending);

  function findInlineMention(
    text: string,
    at: number,
  ): CopilotMentionQuery | null {
    if (!canMention) return null;
    const mention = findCopilotMentionQuery({ text, caret: at });
    return mention === null || mention.start === dismissedStart
      ? null
      : mention;
  }

  function syncCaret(text: string, nextCaret: number): void {
    setCaret(nextCaret);
    if (findCopilotMentionQuery({ text, caret: nextCaret }) === null) {
      setDismissedStart(null);
    }
    const next = findInlineMention(text, nextCaret);
    if (next === null) {
      if (inline !== null) search.clear();
      return;
    }
    if (inline === null || next.query !== inline.query) {
      setHighlightedKey(null);
      search.search(next.query);
    }
  }

  function onTextareaChange(
    event: React.ChangeEvent<HTMLTextAreaElement>,
  ): void {
    onDraftChange(event.target.value);
    syncCaret(event.target.value, event.target.selectionStart);
  }

  function onTextareaSelect(
    event: React.SyntheticEvent<HTMLTextAreaElement>,
  ): void {
    const { value, selectionStart } = event.currentTarget;
    if (selectionStart !== caret) syncCaret(value, selectionStart);
  }

  function moveHighlight(step: number): void {
    if (options.length === 0 || activeEntity === null) return;
    const index = options.indexOf(activeEntity);
    const next = options[(index + step + options.length) % options.length];
    if (next !== undefined) setHighlightedKey(toCopilotEntityKey(next));
  }

  function onTextareaKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ): boolean {
    if (!isOpen) return false;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        moveHighlight(event.key === "ArrowDown" ? 1 : -1);
        return true;
      case "Enter":
      case "Tab":
        if (event.shiftKey || activeEntity === null) return false;
        event.preventDefault();
        pick(activeEntity);
        return true;
      case "Escape":
        event.preventDefault();
        close();
        return true;
      default:
        return false;
    }
  }

  function close(): void {
    if (inline !== null) setDismissedStart(inline.start);
    search.clear();
  }

  function pick(entity: CopilotEntity): void {
    onAddFocus(entity);
    search.clear();
    if (inline === null) return;
    const next = removeCopilotMentionQuery({
      text: draft,
      start: inline.start,
      caret: inline.start + 1 + inline.query.length,
    });
    onDraftChange(next.text);
    setCaret(next.caret);
    // The textarea only holds the new value after React commits it.
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(next.caret, next.caret);
    });
  }

  return {
    onTextareaChange,
    onTextareaSelect,
    onTextareaKeyDown,
    picker: {
      isOpen,
      onClose: close,
      groups,
      isPending: search.isPending,
      error: search.error,
      activeKey: activeEntity === null ? "" : toCopilotEntityKey(activeEntity),
      onActiveKeyChange: setHighlightedKey,
      onPick: pick,
    },
  };
}
