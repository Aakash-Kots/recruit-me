import { describe, expect, test } from "vitest";
import {
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  EditorConflictResolution,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { reduceEditorBuffers } from "@/lib/helpers/workbench/reduce-editor-buffers";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";
import type {
  EditorBuffersDispatch,
  EditorBuffersView,
  EditorBufferView,
  WorkbenchDispatch,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WORKTREE = "wt_a";
const PATH = "src/index.ts";
const KEY = toEditorBufferKey({ worktreeId: WORKTREE, path: PATH });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function edit(action: EditorBuffersDispatch): WorkbenchDispatch {
  return { kind: WorkbenchDispatchKind.EditorBuffers, action };
}

function bufferOf(view: EditorBuffersView): EditorBufferView {
  const buffer = view[KEY];
  if (buffer === undefined) throw new Error("expected a buffer at the fixture key");
  return buffer;
}

// Opens and loads the fixture buffer so a test can start from a clean, saved file.
function loadedView(content = "hello"): EditorBuffersView {
  const opened = reduceEditorBuffers(
    {},
    edit({ kind: EditorBuffersDispatchKind.Opened, worktreeId: WORKTREE, path: PATH }),
  );
  return reduceEditorBuffers(
    opened,
    edit({
      kind: EditorBuffersDispatchKind.Loaded,
      worktreeId: WORKTREE,
      path: PATH,
      content,
      contentHash: "h0",
      mtimeMs: 100,
      languageName: "TypeScript",
    }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceEditorBuffers", () => {
  test("Opened creates a loading placeholder for a new path", () => {
    const view = reduceEditorBuffers(
      {},
      edit({ kind: EditorBuffersDispatchKind.Opened, worktreeId: WORKTREE, path: PATH }),
    );
    expect(bufferOf(view).loadStatus).toBe(EditorBufferLoadStatus.Loading);
  });

  test("Opened keeps an existing buffer and its edits", () => {
    const dirty = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "hello world",
      }),
    );
    const reopened = reduceEditorBuffers(
      dirty,
      edit({ kind: EditorBuffersDispatchKind.Opened, worktreeId: WORKTREE, path: PATH }),
    );
    expect(reopened).toBe(dirty);
    expect(bufferOf(reopened).content).toBe("hello world");
  });

  test("Loaded fills content and marks the buffer clean", () => {
    const buffer = bufferOf(loadedView());
    expect(buffer.loadStatus).toBe(EditorBufferLoadStatus.Loaded);
    expect(buffer.content).toBe("hello");
    expect(buffer.savedContent).toBe("hello");
    expect(buffer.isDirty).toBe(false);
    expect(buffer.languageName).toBe("TypeScript");
  });

  test("Edited to a new value sets dirty; back to saved clears it", () => {
    const dirty = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "changed",
      }),
    );
    expect(bufferOf(dirty).isDirty).toBe(true);

    const clean = reduceEditorBuffers(
      dirty,
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "hello",
      }),
    );
    expect(bufferOf(clean).isDirty).toBe(false);
  });

  test("Edited with no change returns the same reference", () => {
    const view = loadedView();
    const same = reduceEditorBuffers(
      view,
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "hello",
      }),
    );
    expect(same).toBe(view);
  });

  test("Saved adopts the current content and clears dirty", () => {
    const dirty = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "saved body",
      }),
    );
    const saved = reduceEditorBuffers(
      dirty,
      edit({
        kind: EditorBuffersDispatchKind.Saved,
        worktreeId: WORKTREE,
        path: PATH,
        contentHash: "h1",
        mtimeMs: 200,
      }),
    );
    const buffer = bufferOf(saved);
    expect(buffer.savedContent).toBe("saved body");
    expect(buffer.baseHash).toBe("h1");
    expect(buffer.isDirty).toBe(false);
    expect(buffer.isSaving).toBe(false);
  });

  test("SaveConflicted records the disk copy and stops saving", () => {
    const saving = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.SaveStarted,
        worktreeId: WORKTREE,
        path: PATH,
      }),
    );
    const conflicted = reduceEditorBuffers(
      saving,
      edit({
        kind: EditorBuffersDispatchKind.SaveConflicted,
        worktreeId: WORKTREE,
        path: PATH,
        theirsContent: "disk",
        theirsHash: "h2",
        theirsMtimeMs: 300,
      }),
    );
    const buffer = bufferOf(conflicted);
    expect(buffer.isSaving).toBe(false);
    expect(buffer.conflict).toEqual({
      theirsContent: "disk",
      theirsHash: "h2",
      theirsMtimeMs: 300,
    });
  });

  test("ExternalChanged silently reloads a clean buffer", () => {
    const reloaded = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.ExternalChanged,
        worktreeId: WORKTREE,
        path: PATH,
        theirsContent: "agent wrote this",
        theirsHash: "h3",
        theirsMtimeMs: 400,
      }),
    );
    const buffer = bufferOf(reloaded);
    expect(buffer.content).toBe("agent wrote this");
    expect(buffer.conflict).toBeNull();
    expect(buffer.isDirty).toBe(false);
  });

  test("ExternalChanged raises a conflict on a dirty buffer", () => {
    const dirty = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: PATH,
        content: "my edits",
      }),
    );
    const conflicted = reduceEditorBuffers(
      dirty,
      edit({
        kind: EditorBuffersDispatchKind.ExternalChanged,
        worktreeId: WORKTREE,
        path: PATH,
        theirsContent: "their edits",
        theirsHash: "h4",
        theirsMtimeMs: 500,
      }),
    );
    const buffer = bufferOf(conflicted);
    expect(buffer.content).toBe("my edits");
    expect(buffer.conflict?.theirsContent).toBe("their edits");
  });

  test("ConflictResolved TakeTheirs replaces the buffer with the disk copy", () => {
    const conflicted = reduceEditorBuffers(
      reduceEditorBuffers(
        loadedView(),
        edit({
          kind: EditorBuffersDispatchKind.Edited,
          worktreeId: WORKTREE,
          path: PATH,
          content: "mine",
        }),
      ),
      edit({
        kind: EditorBuffersDispatchKind.ExternalChanged,
        worktreeId: WORKTREE,
        path: PATH,
        theirsContent: "theirs",
        theirsHash: "h5",
        theirsMtimeMs: 600,
      }),
    );
    const resolved = reduceEditorBuffers(
      conflicted,
      edit({
        kind: EditorBuffersDispatchKind.ConflictResolved,
        worktreeId: WORKTREE,
        path: PATH,
        resolution: EditorConflictResolution.TakeTheirs,
      }),
    );
    const buffer = bufferOf(resolved);
    expect(buffer.content).toBe("theirs");
    expect(buffer.baseHash).toBe("h5");
    expect(buffer.isDirty).toBe(false);
    expect(buffer.conflict).toBeNull();
  });

  test("ConflictResolved KeepMine advances the base hash but keeps the edits", () => {
    const conflicted = reduceEditorBuffers(
      reduceEditorBuffers(
        loadedView(),
        edit({
          kind: EditorBuffersDispatchKind.Edited,
          worktreeId: WORKTREE,
          path: PATH,
          content: "mine",
        }),
      ),
      edit({
        kind: EditorBuffersDispatchKind.ExternalChanged,
        worktreeId: WORKTREE,
        path: PATH,
        theirsContent: "theirs",
        theirsHash: "h6",
        theirsMtimeMs: 700,
      }),
    );
    const resolved = reduceEditorBuffers(
      conflicted,
      edit({
        kind: EditorBuffersDispatchKind.ConflictResolved,
        worktreeId: WORKTREE,
        path: PATH,
        resolution: EditorConflictResolution.KeepMine,
      }),
    );
    const buffer = bufferOf(resolved);
    expect(buffer.content).toBe("mine");
    expect(buffer.baseHash).toBe("h6");
    expect(buffer.isDirty).toBe(true);
    expect(buffer.conflict).toBeNull();
  });

  test("Closed drops the buffer", () => {
    const closed = reduceEditorBuffers(
      loadedView(),
      edit({ kind: EditorBuffersDispatchKind.Closed, worktreeId: WORKTREE, path: PATH }),
    );
    expect(closed[KEY]).toBeUndefined();
  });

  test("an action for an unknown path is a no-op", () => {
    const view = loadedView();
    const same = reduceEditorBuffers(
      view,
      edit({
        kind: EditorBuffersDispatchKind.Edited,
        worktreeId: WORKTREE,
        path: "src/other.ts",
        content: "x",
      }),
    );
    expect(same).toBe(view);
  });

  test("WorktreeRemoved prunes only the removed worktree's buffers", () => {
    const opened = reduceEditorBuffers(
      loadedView(),
      edit({
        kind: EditorBuffersDispatchKind.Opened,
        worktreeId: "wt_b",
        path: "other.ts",
      }),
    );
    const pruned = reduceEditorBuffers(opened, {
      kind: WorkbenchDispatchKind.WorktreeRemoved,
      worktreeId: WORKTREE,
    });
    expect(pruned[KEY]).toBeUndefined();
    expect(pruned[toEditorBufferKey({ worktreeId: "wt_b", path: "other.ts" })]).toBeDefined();
  });
});
