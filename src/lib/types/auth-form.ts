import type { AuthFlowMode } from "@/lib/enums/auth";
import type {
  AuthFormDispatchKind,
  AuthFormFieldName,
  AuthFormFieldOutcomeKind,
} from "@/lib/enums/auth-form";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The field whose last value was rejected, and why. */
export type AuthFormFieldError = {
  field: AuthFormFieldName;
  message: string;
};

// Field values are absent on purpose: they live in the inputs and are read
// from FormData at submit, so no password ever reaches this state.
/** Which flow the auth form is running, and which inline messages it shows. */
export type AuthFlowState = {
  mode: AuthFlowMode;
  fieldError: AuthFormFieldError | null;
  /** True only on arrival with a callback error, until the reader moves to another flow. */
  isCallbackErrorVisible: boolean;
};

/** What one field's value turned out to be. */
export type AuthFormFieldOutcome =
  | { kind: AuthFormFieldOutcomeKind.Invalid; message: string }
  | { kind: AuthFormFieldOutcomeKind.Valid };

/** What resolveAuthFormField needs to judge one field. */
export type ResolveAuthFormFieldInput = {
  mode: AuthFlowMode;
  field: AuthFormFieldName;
  rawValue: string;
};

/** The copy around one audience's example card in sign-up's preview pane. */
export type SignupPreviewCopy = {
  eyebrow: string;
  heading: string;
  body: string;
  footnote: string;
};

/** Everything that can change the auth form's flow state. */
export type AuthFlowDispatch =
  | { kind: AuthFormDispatchKind.SwitchMode; mode: AuthFlowMode }
  | {
      kind: AuthFormDispatchKind.ValidateField;
      field: AuthFormFieldName;
      outcome: AuthFormFieldOutcome;
    };
