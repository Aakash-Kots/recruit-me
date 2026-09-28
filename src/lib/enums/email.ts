// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which provider delivered an email. */
export enum EmailTransportKind {
  Resend = "resend",
  Console = "console",
}

/** Every email template the server can render. */
export enum EmailTemplateKind {
  SignInLink = "sign_in_link",
  FollowUpOpened = "follow_up_opened",
  FollowUpReminder = "follow_up_reminder",
}
