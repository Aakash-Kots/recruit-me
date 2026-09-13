"use client";

import { AUTH_TERMINAL_MODE_LABELS } from "@/lib/constants/auth-terminal";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthModeChoiceProps = {
  /** False while the greeting is still typing; the buttons stay mounted anyway. */
  isRevealed: boolean;
  onChooseMode: (mode: AuthTerminalMode) => void;
  /** Called when a button takes focus, so tabbing past the greeting skips it. */
  onSkipWelcome: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mounted from the first paint and faded in, rather than rendered once the
// greeting finishes: a page whose only controls arrive on a timer has nothing
// for a keyboard to reach for the second it is on screen.
/** The two real buttons that pick a flow. */
export function AuthModeChoice({
  isRevealed,
  onChooseMode,
  onSkipWelcome,
}: AuthModeChoiceProps) {
  return (
    <div
      role="group"
      aria-label="Choose how to continue"
      className={`flex flex-wrap gap-3 transition-opacity ${isRevealed ? "opacity-100" : "opacity-0"}`}
    >
      {Object.values(AuthTerminalMode).map((mode) => (
        <Button
          key={mode}
          type="button"
          variant={mode === AuthTerminalMode.SignIn ? "default" : "outline"}
          className="flex-1 cursor-pointer"
          onFocus={onSkipWelcome}
          onClick={() => onChooseMode(mode)}
        >
          {AUTH_TERMINAL_MODE_LABELS[mode]}
        </Button>
      ))}
    </div>
  );
}
