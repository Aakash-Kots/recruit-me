"use client";

import { syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { Compartment, EditorState } from "@codemirror/state";
import { unifiedMergeView } from "@codemirror/merge";
import { EditorView } from "@codemirror/view";
import { ArrowSquareOut, CircleNotch } from "@phosphor-icons/react";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";
import { DiffLoadStatus, WorkbenchDiffDispatchKind, WorkbenchDispatchKind } from "@/lib/enums/workbench";
import { detectLanguageByExtension } from "@/lib/helpers/workbench/detect-language-by-extension";
import {
  workbenchEditorTheme,
  workbenchHighlightStyle,
} from "@/lib/helpers/workbench/codemirror-theme";
import { WORKBENCH_DIFF_COLLAPSE_MARGIN } from "@/lib/constants/workbench";
import type { WorkbenchFsHandle } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffFileViewProps = {
  worktreeId: string;
  path: string;
  /** The ref the baseline side reads from; null falls back to the repo's first commit. */
  baselineSha: string | null;
  fs: WorkbenchFsHandle;
  onOpenInEditor: (path: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A read-only unified merge view: the editor holds the current file, the original
// side is the baseline, and the whole thing is rebuilt when the pair finishes loading.
/** The selected file's baseline-vs-current diff, loaded lazily on selection. */
export function DiffFileView({
  worktreeId,
  path,
  baselineSha,
  fs,
  onOpenInEditor,
}: DiffFileViewProps) {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const pair = useWorkbenchStore(
    (state) => state.diff.byWorktreeId[worktreeId]?.fileContentByPath[path] ?? null,
  );

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartmentRef = useRef(new Compartment());

  const loadStatus = pair?.loadStatus ?? DiffLoadStatus.Idle;
  const isBinary = pair?.isBinary ?? false;

  // The external system is the fs channel: an unseen pair is requested once, and
  // the reducer flips it to loading so this never fires twice for one selection.
  useEffect(() => {
    if (loadStatus !== DiffLoadStatus.Idle) return;
    dispatch({
      kind: WorkbenchDispatchKind.Diff,
      action: { kind: WorkbenchDiffDispatchKind.FilePairLoading, worktreeId, path },
    });
    fs.loadFilePair({ worktreeId, path, baselineSha });
  }, [baselineSha, dispatch, fs, loadStatus, path, worktreeId]);

  // The external system is the EditorView, rebuilt from scratch once the pair is
  // in hand: the contents never change afterwards, so there is no reconcile effect.
  useEffect(() => {
    const host = hostRef.current;
    if (host === null || pair === null) return;
    if (pair.loadStatus !== DiffLoadStatus.Loaded || pair.isBinary) return;

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: pair.currentContent,
        extensions: [
          basicSetup,
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          languageCompartmentRef.current.of([]),
          workbenchEditorTheme,
          syntaxHighlighting(workbenchHighlightStyle),
          unifiedMergeView({
            original: pair.baselineContent,
            mergeControls: false,
            collapseUnchanged: { margin: WORKBENCH_DIFF_COLLAPSE_MARGIN },
          }),
        ],
      }),
    });
    viewRef.current = view;

    const languageName = detectLanguageByExtension(path);
    const descriptor =
      languageName === null
        ? undefined
        : languages.find((language) => language.name === languageName);
    let isCancelled = false;
    if (descriptor !== undefined) {
      void descriptor.load().then((support) => {
        if (isCancelled) return;
        view.dispatch({
          effects: languageCompartmentRef.current.reconfigure(support),
        });
      });
    }

    return () => {
      isCancelled = true;
      view.destroy();
      viewRef.current = null;
    };
  }, [pair, path]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-border flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5">
        <span className="text-muted-foreground min-w-0 truncate text-xs">{path}</span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 shrink-0 cursor-pointer gap-1 text-xs"
          onClick={() => onOpenInEditor(path)}
        >
          <ArrowSquareOut aria-hidden className="size-3.5" />
          Open in editor
        </Button>
      </div>

      {loadStatus === DiffLoadStatus.Loading || loadStatus === DiffLoadStatus.Idle ? (
        <div className="flex flex-1 items-center justify-center">
          <CircleNotch
            aria-label="Loading diff"
            className="text-muted-foreground size-5 motion-safe:animate-spin"
          />
        </div>
      ) : loadStatus === DiffLoadStatus.Error ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <p className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
            This file&apos;s diff could not be loaded.
          </p>
        </div>
      ) : isBinary ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <p className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
            Binary file not shown.
          </p>
        </div>
      ) : (
        <div ref={hostRef} className="min-h-0 flex-1 overflow-auto text-sm" />
      )}
    </div>
  );
}
