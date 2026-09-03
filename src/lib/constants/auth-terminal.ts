import type { ZodType } from "zod/v4";
import { AuthTerminalMode } from "@/lib/enums/auth";
import { AuthTerminalStep } from "@/lib/enums/auth-terminal";
import { signInSchema, signUpSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Typed out once on arrival; the newline is rendered with whitespace-pre-wrap. */
export const AUTH_TERMINAL_WELCOME_TEXT =
  "recruit-me — a profile built from what you actually shipped.\nPick up where you left off, or start from scratch.";

/** Milliseconds between characters while the welcome types. */
export const AUTH_TERMINAL_TYPING_DELAY_MS = 22;

/** Seconds between each part of the flow as it fades in. */
export const AUTH_TERMINAL_REVEAL_STEP_SECONDS = 0.09;

// Shorter than an entrance. Leaving is not information, and the reader is
// already waiting on whatever replaces it.
/** Seconds for the outgoing half of a switch between the choice and a flow. */
export const AUTH_TERMINAL_EXIT_SECONDS = 0.18;

/** The fields each flow asks for, in the order it reveals them. */
export const AUTH_TERMINAL_STEP_ORDER: Record<
  AuthTerminalMode,
  readonly AuthTerminalStep[]
> = {
  [AuthTerminalMode.SignIn]: [
    AuthTerminalStep.Email,
    AuthTerminalStep.Password,
  ],
  [AuthTerminalMode.SignUp]: [
    AuthTerminalStep.Name,
    AuthTerminalStep.Email,
    AuthTerminalStep.Password,
  ],
};

// Read off the form schemas rather than restated, and keyed by mode because the
// rules differ: sign-in must not lock out a password that predates min(8).
/** The rule each field validates against, per flow. */
export const AUTH_TERMINAL_STEP_SCHEMAS: Record<
  AuthTerminalMode,
  Record<AuthTerminalStep, ZodType<string>>
> = {
  [AuthTerminalMode.SignIn]: {
    // Sign-in never asks for a name; the entry exists so the lookup is total.
    [AuthTerminalStep.Name]: signUpSchema.shape.name,
    [AuthTerminalStep.Email]: signInSchema.shape.email,
    [AuthTerminalStep.Password]: signInSchema.shape.password,
  },
  [AuthTerminalMode.SignUp]: {
    [AuthTerminalStep.Name]: signUpSchema.shape.name,
    [AuthTerminalStep.Email]: signUpSchema.shape.email,
    [AuthTerminalStep.Password]: signUpSchema.shape.password,
  },
};

/** The lowercase label shown before each field's prompt glyph. */
export const AUTH_TERMINAL_STEP_LABELS: Record<AuthTerminalStep, string> = {
  [AuthTerminalStep.Name]: "name",
  [AuthTerminalStep.Email]: "email",
  [AuthTerminalStep.Password]: "password",
};

/** The accessible name each field carries, since the visible label is a glyph. */
export const AUTH_TERMINAL_STEP_INPUT_LABELS: Record<AuthTerminalStep, string> =
  {
    [AuthTerminalStep.Name]: "Your name",
    [AuthTerminalStep.Email]: "Email address",
    [AuthTerminalStep.Password]: "Password",
  };

// A real type per field rather than one input flipping between them: browsers
// classify a field once, and a node that was text when they saw it is not
// reliably offered as a password later.
/** The input type each field renders as. */
export const AUTH_TERMINAL_STEP_INPUT_TYPES: Record<AuthTerminalStep, string> =
  {
    [AuthTerminalStep.Name]: "text",
    [AuthTerminalStep.Email]: "email",
    [AuthTerminalStep.Password]: "password",
  };

/** Placeholder copy per field; the password field shows none. */
export const AUTH_TERMINAL_STEP_PLACEHOLDERS: Record<AuthTerminalStep, string> =
  {
    [AuthTerminalStep.Name]: "Ada Lovelace",
    [AuthTerminalStep.Email]: "you@example.com",
    [AuthTerminalStep.Password]: "",
  };

// HTML autofill tokens, not domain values. Keyed by mode because a password
// manager offers to generate on new-password and to fill on current-password.
/** The autocomplete token each field carries, per flow. */
export const AUTH_TERMINAL_STEP_AUTOCOMPLETE: Record<
  AuthTerminalMode,
  Record<AuthTerminalStep, string>
> = {
  [AuthTerminalMode.SignIn]: {
    [AuthTerminalStep.Name]: "name",
    [AuthTerminalStep.Email]: "email",
    [AuthTerminalStep.Password]: "current-password",
  },
  [AuthTerminalMode.SignUp]: {
    [AuthTerminalStep.Name]: "name",
    [AuthTerminalStep.Email]: "email",
    [AuthTerminalStep.Password]: "new-password",
  },
};

// Echoed back as a command once a flow starts, so the surface says which of the
// two the reader is standing in without a heading that is not a terminal line.
/** The command each flow reads as, once it is running. */
export const AUTH_TERMINAL_MODE_COMMANDS: Record<AuthTerminalMode, string> = {
  [AuthTerminalMode.SignIn]: "login",
  [AuthTerminalMode.SignUp]: "signup",
};

/** The label on each flow's button on the welcome screen. */
export const AUTH_TERMINAL_MODE_LABELS: Record<AuthTerminalMode, string> = {
  [AuthTerminalMode.SignIn]: "Log in",
  [AuthTerminalMode.SignUp]: "Sign up",
};

/** The label on the submit button, and what it reads while the call is in flight. */
export const AUTH_TERMINAL_SUBMIT_LABELS: Record<AuthTerminalMode, string> = {
  [AuthTerminalMode.SignIn]: "Sign in",
  [AuthTerminalMode.SignUp]: "Create account",
};

/** What the submit button reads while Better Auth is answering. */
export const AUTH_TERMINAL_PENDING_LABELS: Record<AuthTerminalMode, string> = {
  [AuthTerminalMode.SignIn]: "Signing in…",
  [AuthTerminalMode.SignUp]: "Creating account…",
};

// Held back until the password field is on screen. Reassurance offered before
// there is anything to be uneasy about is just noise above the first prompt.
/** Printed at the password step, because the layout is unfamiliar and the stakes are not. */
export const AUTH_TERMINAL_SECURITY_NOTE =
  "An ordinary form, asked one question at a time. Same encrypted connection, same password manager.";
