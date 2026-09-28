import type { ZodType } from "zod/v4";
import { AuthFlowMode } from "@/lib/enums/auth";
import { AuthFormFieldName } from "@/lib/enums/auth-form";
import {
  signInLinkRequestSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/schemas";
import type { SignupPreviewCopy } from "@/lib/types/auth-form";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The fields each flow renders, top to bottom. */
export const AUTH_FORM_FIELD_ORDER: Record<
  AuthFlowMode,
  readonly AuthFormFieldName[]
> = {
  [AuthFlowMode.SignIn]: [AuthFormFieldName.Email, AuthFormFieldName.Password],
  [AuthFlowMode.SignUp]: [
    AuthFormFieldName.Name,
    AuthFormFieldName.Email,
    AuthFormFieldName.Password,
  ],
  [AuthFlowMode.SignInLink]: [AuthFormFieldName.Email],
};

// Read off the form schemas rather than restated, and keyed by mode because the
// rules differ: sign-in must not lock out a password that predates min(8).
/** The rule each field validates against, per flow. */
export const AUTH_FORM_FIELD_SCHEMAS: Record<
  AuthFlowMode,
  Record<AuthFormFieldName, ZodType<string>>
> = {
  [AuthFlowMode.SignIn]: {
    // Sign-in never asks for a name; the entry exists so the lookup is total.
    [AuthFormFieldName.Name]: signUpSchema.shape.name,
    [AuthFormFieldName.Email]: signInSchema.shape.email,
    [AuthFormFieldName.Password]: signInSchema.shape.password,
  },
  [AuthFlowMode.SignUp]: {
    [AuthFormFieldName.Name]: signUpSchema.shape.name,
    [AuthFormFieldName.Email]: signUpSchema.shape.email,
    [AuthFormFieldName.Password]: signUpSchema.shape.password,
  },
  [AuthFlowMode.SignInLink]: {
    // Sign-in-link only ever asks for the email; the other two entries exist
    // so the lookup stays total.
    [AuthFormFieldName.Name]: signUpSchema.shape.name,
    [AuthFormFieldName.Email]: signInLinkRequestSchema.shape.email,
    [AuthFormFieldName.Password]: signInSchema.shape.password,
  },
};

/** The visible label above each field. */
export const AUTH_FORM_FIELD_LABELS: Record<AuthFormFieldName, string> = {
  [AuthFormFieldName.Name]: "Name",
  [AuthFormFieldName.Email]: "Email address",
  [AuthFormFieldName.Password]: "Password",
};

/** The input type each field renders as. */
export const AUTH_FORM_FIELD_INPUT_TYPES: Record<AuthFormFieldName, string> = {
  [AuthFormFieldName.Name]: "text",
  [AuthFormFieldName.Email]: "email",
  [AuthFormFieldName.Password]: "password",
};

/** Placeholder copy per field; the password field shows none. */
export const AUTH_FORM_FIELD_PLACEHOLDERS: Record<AuthFormFieldName, string> = {
  [AuthFormFieldName.Name]: "Ada Lovelace",
  [AuthFormFieldName.Email]: "you@example.com",
  [AuthFormFieldName.Password]: "",
};

// HTML autofill tokens, not domain values. Keyed by mode because a password
// manager offers to generate on new-password and to fill on current-password.
/** The autocomplete token each field carries, per flow. */
export const AUTH_FORM_FIELD_AUTOCOMPLETE: Record<
  AuthFlowMode,
  Record<AuthFormFieldName, string>
> = {
  [AuthFlowMode.SignIn]: {
    [AuthFormFieldName.Name]: "name",
    [AuthFormFieldName.Email]: "email",
    [AuthFormFieldName.Password]: "current-password",
  },
  [AuthFlowMode.SignUp]: {
    [AuthFormFieldName.Name]: "name",
    [AuthFormFieldName.Email]: "email",
    [AuthFormFieldName.Password]: "new-password",
  },
  [AuthFlowMode.SignInLink]: {
    [AuthFormFieldName.Name]: "name",
    [AuthFormFieldName.Email]: "email",
    [AuthFormFieldName.Password]: "current-password",
  },
};

/** The label on each flow's submit button. */
export const AUTH_FORM_SUBMIT_LABELS: Record<AuthFlowMode, string> = {
  [AuthFlowMode.SignIn]: "Sign in",
  [AuthFlowMode.SignUp]: "Create account",
  [AuthFlowMode.SignInLink]: "Email me a link",
};

/** What the submit button reads while Better Auth is answering. */
export const AUTH_FORM_PENDING_LABELS: Record<AuthFlowMode, string> = {
  [AuthFlowMode.SignIn]: "Signing in…",
  [AuthFlowMode.SignUp]: "Creating account…",
  [AuthFlowMode.SignInLink]: "Sending…",
};

/** The page heading for each flow. */
export const AUTH_FORM_HEADINGS: Record<AuthFlowMode, string> = {
  [AuthFlowMode.SignIn]: "Sign in to recruit-me",
  [AuthFlowMode.SignUp]: "Create your account",
  [AuthFlowMode.SignInLink]: "Sign in to recruit-me",
};

/** The divider between the GitHub button and the email fields, per flow. */
export const AUTH_FORM_DIVIDER_LABELS: Record<AuthFlowMode, string> = {
  [AuthFlowMode.SignIn]: "or sign in with email",
  [AuthFlowMode.SignUp]: "or use your email",
  [AuthFlowMode.SignInLink]: "or sign in with email",
};

/** The text link from the password flow into the sign-in-link flow. */
export const AUTH_FORM_SIGN_IN_LINK_SWITCH_LABEL =
  "Email me a sign-in link instead";

/** The text link from the sign-in-link flow back to the password flow. */
export const AUTH_FORM_PASSWORD_SWITCH_LABEL = "Use a password instead";

/** The text link that clears a refused email so another can be tried. */
export const AUTH_FORM_TRY_DIFFERENT_EMAIL_LABEL = "Try a different email";

/** The prompt below the card that leads from signing in to signing up. */
export const AUTH_FORM_SIGN_UP_PROMPT = "New to recruit-me?";

/** The link text below the card that leads from signing in to signing up. */
export const AUTH_FORM_SIGN_UP_LINK_LABEL = "Create an account";

/** The prompt below the card that leads from signing up to signing in. */
export const AUTH_FORM_SIGN_IN_PROMPT = "Already have an account?";

/** The link text below the card that leads from signing up to signing in. */
export const AUTH_FORM_SIGN_IN_LINK_LABEL = "Sign in";

/** The hint beside the password label on sign-up. */
export const AUTH_FORM_PASSWORD_HINT = "At least 8 characters";

// The middle step is the /welcome picker, which splits the rest by intent.
/** The steps shown under the sign-up card, the first being the account itself. */
export const SIGNUP_NEXT_STEPS: readonly string[] = [
  "Account",
  "What you're here for",
  "Get set up",
];

/** The accessible name of the next-steps strip under the sign-up card. */
export const SIGNUP_NEXT_STEPS_LABEL = "What happens next";

/** The copy around the example card in sign-up's preview pane. */
export const SIGNUP_PREVIEW_COPY: SignupPreviewCopy = {
  eyebrow: "What your profile becomes",
  heading: "Evidence a company can check, not a list of keywords",
  body: "Everyone gets a profile built from their real work. Next you'll say whether you're here to hire or to take an assessment.",
  footnote:
    "Example profile. You choose whether companies can find yours in search.",
};
