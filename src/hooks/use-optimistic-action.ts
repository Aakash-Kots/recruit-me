"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import type { ActionResult } from "@/lib/types/api";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OptimisticUpdate<TState> = (current: TState) => TState;

type OptimisticCommit<TState, TData> = {
  /** How the screen should look the moment the user acts. */
  apply: OptimisticUpdate<TState>;
  /** The server action that makes it true; it should set `refreshRouter`. */
  action: () => Promise<ActionResult<TData>>;
  onSuccess?: (data: TData) => void;
  /** Runs after the rollback, for local state the optimistic update cleared (a draft, a dialog). */
  onError?: (message: string) => void;
};

type OptimisticAction<TState> = {
  state: TState;
  commit: <TData>(change: OptimisticCommit<TState, TData>) => void;
  isPending: boolean;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The server prop is the base: the optimistic layer drops when the transition
// ends, leaving either the old prop (rollback) or the one the action refreshed.
/** Show a change immediately, confirm it with a server action, and roll back with a toast if it fails. */
export function useOptimisticAction<TState>(serverState: TState): OptimisticAction<TState> {
  const [state, addOptimistic] = useOptimistic<TState, OptimisticUpdate<TState>>(
    serverState,
    (current, update) => update(current),
  );
  const [isPending, startTransition] = useTransition();

  function commit<TData>({ apply, action, onSuccess, onError }: OptimisticCommit<TState, TData>) {
    startTransition(async () => {
      addOptimistic(apply);
      let errorMessage: string;
      try {
        const result = await action();
        if (result.ok) {
          onSuccess?.(result.data);
          return;
        }
        errorMessage = result.error.message;
      } catch {
        errorMessage = ACTION_FALLBACK_ERROR_MESSAGE;
      }
      toast.error(errorMessage);
      onError?.(errorMessage);
    });
  }

  return { state, commit, isPending };
}
