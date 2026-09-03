// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One form-level message rather than per-field errors: Better Auth answers with
// whole-form failures, so field-level state would have nothing to bind to. The
// terminal's per-field errors come from the reducer, not from here.
/** State the credential form's useActionState reducer returns. */
export type AuthFormState = {
  errorMessage: string | null;
};
