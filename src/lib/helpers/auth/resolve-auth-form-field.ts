import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import { AUTH_FORM_FIELD_SCHEMAS } from "@/lib/constants/auth-form";
import { AuthFormFieldOutcomeKind } from "@/lib/enums/auth-form";
import type {
  AuthFormFieldOutcome,
  ResolveAuthFormFieldInput,
} from "@/lib/types/auth-form";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Validate one field's value against its flow's schema. */
export function resolveAuthFormField({
  mode,
  field,
  rawValue,
}: ResolveAuthFormFieldInput): AuthFormFieldOutcome {
  const parsed = AUTH_FORM_FIELD_SCHEMAS[mode][field].safeParse(rawValue);

  return parsed.success
    ? { kind: AuthFormFieldOutcomeKind.Valid }
    : {
        kind: AuthFormFieldOutcomeKind.Invalid,
        message: parsed.error.issues[0]?.message ?? AUTH_FALLBACK_ERROR_MESSAGE,
      };
}
