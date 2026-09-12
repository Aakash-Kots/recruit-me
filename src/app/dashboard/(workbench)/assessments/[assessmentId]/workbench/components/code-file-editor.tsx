"use client";

import { syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { CircleNotch, Warning } from "@phosphor-icons/react";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";
import {
  EditorBufferLoadStatus,
  EditorBuffersDispatchKind,
  EditorConflictResolution,
  TelemetrySurface,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import {
  workbenchEditorTheme,
  workbenchHighlightStyle,
} from "@/lib/helpers/workbench/codemirror-theme";
import { toEditorBufferKey } from "@/lib/helpers/workbench/to-editor-buffer-key";
import type { WorkbenchFsHandle } from "@/lib/types/workbench";
import { Alert, AlertDescription, AlertTitle } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CodeFileEditorProps = {
  worktreeId: string;
  path: string;
  fs: WorkbenchFsHandle;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Distinguishes a programmatic reconcile (an external reload writing the disk
// copy in) from a keystroke, so the update listener never echoes its own sync.
const syncAnnotation = Annotation.define<boolean>();

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The EditorView is a non-React system held in a ref and synced through effects:
// React owns the buffer metadata (dirty, conflict, load status), never the text.
/** One writable CodeMirror buffer for a file tab, reading and writing over the fs channel. */
export function CodeFileEditor({ worktreeId, path, fs }: CodeFileEditorProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const key = toEditorBufferKey({ worktreeId, path });

  const loadStatus = useWorkbenchStore(
    (state) => state.editorBuffers[key]?.loadStatus ?? EditorBufferLoadStatus.Loading,
  );
  const languageName = useWorkbenchStore(
    (state) => state.editorBuffers[key]?.languageName ?? null,
  );
  const conflict = useWorkbenchStore(
    (state) => state.editorBuffers[key]?.conflict ?? null,
  );
  const errorMessage = useWorkbenchStore(
    (state) => state.editorBuffers[key]?.errorMessage ?? null,
  );

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartmentRef = useRef(new Compartment());

  // The save closure the keymap fires; kept in a ref so the once-built view calls
  // the current handler rather than the one captured at construction.
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = () => fs.saveFile({ worktreeId, path });
  }, [fs, worktreeId, path]);

  // The external system is the EditorView: built once for this tab, destroyed on
  // unmount, seeded from the buffer already in the store so it never blank-flashes.
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;

    const initialContent =
      useWorkbenchStore.getState().editorBuffers[key]?.content ?? "";

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initialContent,
        extensions: [
          basicSetup,
          keymap.of([
            {
              key: "Mod-s",
              preventDefault: true,
              run: () => {
                saveRef.current();
                return true;
              },
            },
          ]),
          languageCompartmentRef.current.of([]),
          workbenchEditorTheme,
          syntaxHighlighting(workbenchHighlightStyle),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (update.transactions.some((tr) => tr.annotation(syncAnnotation))) {
              return;
            }
            dispatch({
              kind: WorkbenchDispatchKind.EditorBuffers,
              action: {
                kind: EditorBuffersDispatchKind.Edited,
                worktreeId,
                path,
                content: update.state.doc.toString(),
              },
            });
          }),
        ],
      }),
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [dispatch, key, path, worktreeId]);

  // The external system is the store: an external reload (or Take theirs) changes
  // `content` from outside the view, and only then is the doc rewritten in place.
  useEffect(() => {
    return useWorkbenchStore.subscribe((state) => {
      const view = viewRef.current;
      const buffer = state.editorBuffers[key];
      if (view === null || buffer === undefined) return;
      if (buffer.content === view.state.doc.toString()) return;

      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: buffer.content },
        annotations: syncAnnotation.of(true),
      });
    });
  }, [key]);

  // The external system is `@codemirror/language-data`, which pulls each grammar
  // as a dynamic import so the base bundle never ships a language it will not use.
  useEffect(() => {
    if (languageName === null) return;
    const descriptor = languages.find((language) => language.name === languageName);
    if (descriptor === undefined) return;

    let isCancelled = false;
    void descriptor.load().then((support) => {
      const view = viewRef.current;
      if (isCancelled || view === null) return;
      view.dispatch({
        effects: languageCompartmentRef.current.reconfigure(support),
      });
    });

    return () => {
      isCancelled = true;
    };
  }, [languageName]);

  return (
    <div
      data-telemetry-surface={TelemetrySurface.Editor}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      {conflict !== null ? (
        <Alert variant="destructive" className="m-2 w-auto">
          <Warning aria-hidden className="size-4" />
          <AlertTitle>This file changed on disk</AlertTitle>
          <AlertDescription className="flex-col items-start gap-2">
            <span>
              Someone or something else edited this file while you had unsaved
              changes.
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="cursor-pointer"
                onClick={() => {
                  dispatch({
                    kind: WorkbenchDispatchKind.EditorBuffers,
                    action: {
                      kind: EditorBuffersDispatchKind.ConflictResolved,
                      worktreeId,
                      path,
                      resolution: EditorConflictResolution.KeepMine,
                    },
                  });
                  fs.saveFile({ worktreeId, path });
                }}
              >
                Keep mine
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="cursor-pointer"
                onClick={() =>
                  dispatch({
                    kind: WorkbenchDispatchKind.EditorBuffers,
                    action: {
                      kind: EditorBuffersDispatchKind.ConflictResolved,
                      worktreeId,
                      path,
                      resolution: EditorConflictResolution.TakeTheirs,
                    },
                  })
                }
              >
                Take theirs
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden text-sm" />

      {loadStatus === EditorBufferLoadStatus.Loading ? (
        <div className="bg-card/60 absolute inset-0 flex items-center justify-center">
          <CircleNotch
            aria-label="Loading file"
            className="text-muted-foreground size-5 motion-safe:animate-spin"
          />
        </div>
      ) : null}

      {loadStatus === EditorBufferLoadStatus.Error ? (
        <div className="bg-card absolute inset-0 flex items-center justify-center p-6">
          <p className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
            {errorMessage ?? "This file could not be opened."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
