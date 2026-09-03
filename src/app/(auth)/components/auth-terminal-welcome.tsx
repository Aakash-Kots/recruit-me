"use client";

import { AUTH_TERMINAL_WELCOME_TEXT } from "@/lib/constants/auth-terminal";
import { TerminalCaret } from "@/shared-components/terminal-caret";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalWelcomeProps = {
  /** The prefix revealed so far; the typewriter itself lives in the parent. */
  visibleText: string;
  isTyping: boolean;
  onSkip: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The greeting, typed out once on arrival. */
export function AuthTerminalWelcome({
  visibleText,
  isTyping,
  onSkip,
}: AuthTerminalWelcomeProps) {
  return (
    <p
      onPointerDown={onSkip}
      className="text-muted-foreground cursor-pointer text-pretty whitespace-pre-wrap"
    >
      {/* The whole greeting for assistive technology, which would otherwise be
          handed one character at a time as the animated copy grows. */}
      <span className="sr-only">{AUTH_TERMINAL_WELCOME_TEXT}</span>
      <span aria-hidden="true">{visibleText}</span>
      <TerminalCaret isBlinking={isTyping} />
    </p>
  );
}
