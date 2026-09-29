"use client";

import { useEffect, useState } from "react";
import { COMPANY_CONTEXT_SCENE_MIN_MS } from "@/lib/constants/company-context";
import { CompanyContextView } from "@/lib/enums/company-context";
import { resolveCompanyContextView } from "@/lib/helpers/company-context/resolve-company-context-view";
import { resolveResumedCompanyContextScene } from "@/lib/helpers/company-context/resolve-resumed-company-context-scene";
import type {
  CompanyContextSceneBatch,
  CompanyDocumentItem,
  CompanyDocumentSummary,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCompanyContextSceneInput = {
  items: CompanyDocumentItem[];
  /** The documents the page rendered with, to pick a scene back up after a reload. */
  initialDocuments: readonly CompanyDocumentSummary[];
  serverNow: Date;
};

type CompanyContextScene = {
  view: CompanyContextView;
  /** The batch's rows, still held once the scene ends so it can fade out whole. */
  sceneItems: CompanyDocumentItem[];
  isHoldElapsed: boolean;
  startScene: (itemKeys: readonly string[]) => void;
  extendScene: (itemKeys: readonly string[]) => void;
  dismissScene: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// A batch is only ever started by a first upload; once the view moves on the
// batch is dropped, so a later re-ingest can never pull the scene back up.
/** Which face the company context editor shows, and the processing scene's batch. */
export function useCompanyContextScene({
  items,
  initialDocuments,
  serverNow,
}: UseCompanyContextSceneInput): CompanyContextScene {
  const [sceneBatch, setSceneBatch] = useState<CompanyContextSceneBatch | null>(() =>
    resolveResumedCompanyContextScene({ documents: initialDocuments, serverNow }),
  );
  const [endedItemKeys, setEndedItemKeys] = useState<readonly string[]>([]);
  const view = resolveCompanyContextView({ items, sceneBatch });

  function endScene(batch: CompanyContextSceneBatch) {
    setEndedItemKeys(batch.itemKeys);
    setSceneBatch(null);
  }

  if (sceneBatch !== null && view !== CompanyContextView.Scene) endScene(sceneBatch);
  const sceneItemKeys = sceneBatch?.itemKeys ?? endedItemKeys;

  const batchId = sceneBatch?.batchId ?? null;
  const isHoldElapsed = sceneBatch?.isHoldElapsed ?? true;

  // The external system is the timer.
  useEffect(() => {
    if (batchId === null || isHoldElapsed) return;
    const timeoutId = window.setTimeout(() => {
      setSceneBatch((current) =>
        current?.batchId === batchId ? { ...current, isHoldElapsed: true } : current,
      );
    }, COMPANY_CONTEXT_SCENE_MIN_MS);
    return () => window.clearTimeout(timeoutId);
  }, [batchId, isHoldElapsed]);

  return {
    view,
    sceneItems: items.filter((item) => sceneItemKeys.includes(item.key)),
    isHoldElapsed,
    startScene: (itemKeys) =>
      setSceneBatch({ batchId: crypto.randomUUID(), itemKeys, isHoldElapsed: false }),
    extendScene: (itemKeys) =>
      setSceneBatch((current) =>
        current === null
          ? current
          : { ...current, itemKeys: [...current.itemKeys, ...itemKeys] },
      ),
    dismissScene: () => {
      if (sceneBatch !== null) endScene(sceneBatch);
    },
  };
}
