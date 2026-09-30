import type { SessionMessage } from "./session-message.ts";
import { toRepoPath } from "./to-repo-path.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadSessionStatsInput = {
  messages: readonly SessionMessage[];
  /** The repo's real path, which OpenCode resolves read paths against. */
  repo: string;
};

/** How far one review session went: model steps taken and repo files opened. */
export type SessionStats = {
  steps: number;
  openedPaths: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each model call opens with a step-start part, so they count the calls the
// agent's step cap limits.
/** The steps a session took and the repo files its completed reads opened. */
export function readSessionStats({ messages, repo }: ReadSessionStatsInput): SessionStats {
  const parts = messages.flatMap((message) => message.parts);
  const openedPaths = parts.flatMap((part) => {
    if (part.type !== "tool" || part.tool !== "read" || part.state.status !== "completed") {
      return [];
    }
    const path = toRepoPath(repo, part.state.input.filePath);
    return path === null ? [] : [path];
  });
  return {
    steps: parts.filter((part) => part.type === "step-start").length,
    openedPaths: [...new Set(openedPaths)].toSorted(),
  };
}
