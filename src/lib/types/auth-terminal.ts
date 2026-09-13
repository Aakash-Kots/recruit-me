import type { AuthTerminalMode } from "@/lib/enums/auth";
import type {
  AuthTerminalDispatchKind,
  AuthTerminalPhase,
  AuthTerminalStep,
  AuthTerminalStepOutcomeKind,
} from "@/lib/enums/auth-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The field whose last answer was rejected, and why. */
export type AuthTerminalFieldError = {
  step: AuthTerminalStep;
  message: string;
};

// Field values are absent on purpose: they live in the uncontrolled inputs and
// are read from FormData at submit, so no password ever reaches React state.
/** The terminal's choreography — which flow, how much of it is on screen. */
export type AuthTerminalState = {
  phase: AuthTerminalPhase;
  /** Null until a flow is picked; preset on /signup and on an OAuth error return. */
  mode: AuthTerminalMode | null;
  /** How many steps of AUTH_TERMINAL_STEP_ORDER[mode] are revealed. */
  revealedStepCount: number;
  fieldError: AuthTerminalFieldError | null;
  /** True only on arrival with a callback error, until the reader moves to another flow. */
  isCallbackErrorVisible: boolean;
};

/** What one answered field means for the flow, decided in one pure pass. */
export type AuthTerminalStepOutcome =
  | { kind: AuthTerminalStepOutcomeKind.Invalid; message: string }
  | { kind: AuthTerminalStepOutcomeKind.Advanced; nextStep: AuthTerminalStep }
  | { kind: AuthTerminalStepOutcomeKind.Ready };

/** What resolveAuthTerminalStep needs to judge one answered field. */
export type ResolveAuthTerminalStepInput = {
  mode: AuthTerminalMode;
  step: AuthTerminalStep;
  rawValue: string;
};

/** Everything that can change the auth terminal's state. */
export type AuthTerminalDispatch =
  | { kind: AuthTerminalDispatchKind.FinishWelcome }
  | { kind: AuthTerminalDispatchKind.ChooseMode; mode: AuthTerminalMode }
  | { kind: AuthTerminalDispatchKind.SwitchMode; mode: AuthTerminalMode }
  | {
      kind: AuthTerminalDispatchKind.Step;
      step: AuthTerminalStep;
      outcome: AuthTerminalStepOutcome;
    }
  | { kind: AuthTerminalDispatchKind.Back };
