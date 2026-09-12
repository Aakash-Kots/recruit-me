import type { EditorBufferKeyInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Worktree-scoped rather than 06's flat `file:<path>` tab id: the same path in
// two worktrees is two buffers, so the worktree has to be part of the key.
/** The store key for one open buffer, e.g. `wt_abc:src/index.ts`. */
export function toEditorBufferKey({ worktreeId, path }: EditorBufferKeyInput): string {
  return `${worktreeId}:${path}`;
}
