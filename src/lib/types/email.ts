import type { EmailTemplateKind, EmailTransportKind } from "@/lib/enums/email";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Props for the generic sign-in-link email. */
export type SignInLinkEmailProps = {
  signInUrl: string;
  expiresInMinutes: number;
};

/** The two emails a candidate's recorded follow-up sends. */
export type FollowUpEmailTemplateKind =
  | EmailTemplateKind.FollowUpOpened
  | EmailTemplateKind.FollowUpReminder;

/** Props for the follow-up opened and reminder emails. */
export type FollowUpEmailProps = {
  workspaceName: string;
  briefTitle: string;
  questionCount: number;
  totalSuggestedMinutes: number;
  /** The due date already formatted in the candidate's time zone. */
  dueAtLabel: string;
  followUpUrl: string;
};

/** A template and its props; the kind selects the component and the subject. */
export type EmailTemplateInput =
  | {
      kind: EmailTemplateKind.SignInLink;
      props: SignInLinkEmailProps;
    }
  | {
      kind: FollowUpEmailTemplateKind;
      props: FollowUpEmailProps;
    };

/** What `sendEmail` needs from a caller. */
export type SendEmailInput = {
  to: string;
  template: EmailTemplateInput;
};

/** A template rendered into its three deliverable parts. */
export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

/** A rendered email addressed for a transport. */
export type OutboundEmail = RenderedEmail & {
  from: string;
  to: string;
};

// A union rather than a nullable id: a Resend delivery always has the id Resend
// assigned, and a console delivery never does.
/** The JSON-safe result of a send; never carries the body or a link. */
export type EmailDelivery =
  | { transportKind: EmailTransportKind.Resend; providerMessageId: string }
  | { transportKind: EmailTransportKind.Console; providerMessageId: null };
