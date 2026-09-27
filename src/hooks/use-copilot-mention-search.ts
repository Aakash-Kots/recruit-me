"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { searchCopilotMentionsAction } from "@/app/org/[orgSlug]/actions";
import { COPILOT_MENTION_DEBOUNCE_MS } from "@/lib/constants/copilot";
import type {
  CopilotMentionGroup,
  CopilotMentionSearchHandle,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCopilotMentionSearchInput = {
  organizationId: string;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Debounced from the input events that change the query, not from an effect on it,
// and a reply to a query since superseded is dropped rather than shown late.
/** Debounced workspace search behind the composer's @ picker. */
export function useCopilotMentionSearch({
  organizationId,
}: UseCopilotMentionSearchInput): CopilotMentionSearchHandle {
  const [groups, setGroups] = useState<CopilotMentionGroup[]>([]);
  const [error, setError] = useState<string | null>(null);
  // True from the keystroke, not the request, so the wait never reads as "no matches".
  const [isScheduled, setIsScheduled] = useState(false);
  const [isRequesting, startTransition] = useTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRequestRef = useRef(0);

  // The external system is the pending debounce timer, which must not fire after unmount.
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  function cancelPending(): number {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    latestRequestRef.current += 1;
    return latestRequestRef.current;
  }

  function search(query: string): void {
    const requestId = cancelPending();
    setIsScheduled(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setIsScheduled(false);
      startTransition(async () => {
        const result = await searchCopilotMentionsAction({
          organizationId,
          query,
        });
        if (requestId !== latestRequestRef.current) return;
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setError(null);
        setGroups(result.data.groups);
      });
    }, COPILOT_MENTION_DEBOUNCE_MS);
  }

  function clear(): void {
    cancelPending();
    setIsScheduled(false);
    setGroups([]);
    setError(null);
  }

  return {
    groups,
    isPending: isScheduled || isRequesting,
    error,
    search,
    clear,
  };
}
