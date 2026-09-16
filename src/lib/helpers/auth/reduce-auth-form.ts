import {
  AuthFormDispatchKind,
  AuthFormFieldOutcomeKind,
} from "@/lib/enums/auth-form";
import type { AuthFlowDispatch, AuthFlowState } from "@/lib/types/auth-form";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Advance the auth form's flow state. Pure: no values, no async, no ids. */
export function reduceAuthForm(
  state: AuthFlowState,
  dispatch: AuthFlowDispatch,
): AuthFlowState {
  switch (dispatch.kind) {
    case AuthFormDispatchKind.SwitchMode: {
      if (state.mode === dispatch.mode) return state;

      return {
        mode: dispatch.mode,
        fieldError: null,
        isCallbackErrorVisible: false,
      };
    }

    case AuthFormDispatchKind.ValidateField: {
      if (dispatch.outcome.kind === AuthFormFieldOutcomeKind.Invalid) {
        return {
          ...state,
          fieldError: {
            field: dispatch.field,
            message: dispatch.outcome.message,
          },
        };
      }

      // Only the field that was wrong can clear its own message: a valid
      // password says nothing about the email still sitting above it.
      if (state.fieldError?.field !== dispatch.field) return state;

      return { ...state, fieldError: null };
    }
  }
}
