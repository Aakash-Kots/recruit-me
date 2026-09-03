import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import {
  AUTH_TERMINAL_STEP_ORDER,
  AUTH_TERMINAL_STEP_SCHEMAS,
} from "@/lib/constants/auth-terminal";
import { AuthTerminalStepOutcomeKind } from "@/lib/enums/auth-terminal";
import type {
  AuthTerminalStepOutcome,
  ResolveAuthTerminalStepInput,
} from "@/lib/types/auth-terminal";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Validate one answered field and say whether the flow advances or can submit. */
export function resolveAuthTerminalStep({
  mode,
  step,
  rawValue,
}: ResolveAuthTerminalStepInput): AuthTerminalStepOutcome {
  const parsed = AUTH_TERMINAL_STEP_SCHEMAS[mode][step].safeParse(rawValue);
  if (!parsed.success) {
    return {
      kind: AuthTerminalStepOutcomeKind.Invalid,
      message: parsed.error.issues[0]?.message ?? AUTH_FALLBACK_ERROR_MESSAGE,
    };
  }

  const order = AUTH_TERMINAL_STEP_ORDER[mode];
  const nextStep = order[order.indexOf(step) + 1];

  return nextStep === undefined
    ? { kind: AuthTerminalStepOutcomeKind.Ready }
    : { kind: AuthTerminalStepOutcomeKind.Advanced, nextStep };
}
