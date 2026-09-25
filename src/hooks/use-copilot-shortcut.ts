"use client";

import { useEffect } from "react";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COPILOT_SHORTCUT_KEY = "j";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The external system is the workspace-wide Cmd/Ctrl+J shortcut; a held key's
// auto-repeat is ignored so one press never fires twice.
/** Run `onTrigger` whenever the recruiter presses Cmd/Ctrl+J anywhere on the page. */
export function useCopilotShortcut(onTrigger: () => void): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.repeat) return;
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== COPILOT_SHORTCUT_KEY
      ) {
        return;
      }
      event.preventDefault();
      onTrigger();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onTrigger]);
}
