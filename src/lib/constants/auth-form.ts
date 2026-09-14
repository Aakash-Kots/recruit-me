import type { ZodType } from "zod/v4";
import { AuthAudience, AuthFlowMode } from "@/lib/enums/auth";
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

/** The accessible name of sign-up's audience toggle. */
export const AUTH_AUDIENCE_TOGGLE_LABEL = "What brings you to recruit-me";

/** Each option in sign-up's audience toggle. */
export const AUTH_AUDIENCE_LABELS: Record<AuthAudience, string> = {
  [AuthAudience.Candidate]: "I'm looking for work",
  [AuthAudience.Company]: "I'm hiring",
};

/** The links below the sign-in card that lead into sign-up with an audience preselected. */
export const AUTH_FORM_SIGN_UP_AUDIENCE_LINK_LABELS: Record<
  AuthAudience,
  string
> = {
  [AuthAudience.Candidate]: "Find work",
  [AuthAudience.Company]: "start hiring",
};

/** The word between the two audience links below the sign-in card. */
export const AUTH_FORM_SIGN_UP_AUDIENCE_LINK_JOINER = "or";

/** The email field's label when a company is signing up. */
export const AUTH_FORM_WORK_EMAIL_LABEL = "Work email";

/** The hint beside the password label on sign-up. */
export const AUTH_FORM_PASSWORD_HINT = "At least 8 characters";

/** The divider above the GitHub button when it comes after the email form. */
export const AUTH_FORM_TRAILING_DIVIDER_LABEL = "or";

/** The steps shown under the sign-up card, the first being the account itself. */
export const SIGNUP_NEXT_STEPS: Record<AuthAudience, readonly string[]> = {
  [AuthAudience.Candidate]: ["Account", "Connect GitHub", "Add resume"],
  [AuthAudience.Company]: ["Account", "Company workspace", "Invite team"],
};

/** The accessible name of the next-steps strip under the sign-up card. */
export const SIGNUP_NEXT_STEPS_LABEL = "What happens next";

/** The copy around each audience's example card in sign-up's preview pane. */
export const SIGNUP_PREVIEW_COPY: Record<AuthAudience, SignupPreviewCopy> = {
  [AuthAudience.Candidate]: {
    eyebrow: "What your profile becomes",
    heading: "Evidence a company can check, not a list of keywords",
    body: "Connect GitHub and add your resume. recruit-me builds the profile, and every claim on it links to the work behind it.",
    footnote:
      "Example profile. You choose whether companies can find yours in search.",
  },
  [AuthAudience.Company]: {
    eyebrow: "What your workspace does",
    heading: "Search by what people built, then check the evidence",
    body: "Describe the engineer you need. recruit-me ranks candidates by their real work and shows the commits behind every claim.",
    footnote:
      "Example workspace. Next you'll name your company and invite teammates.",
  },
};
