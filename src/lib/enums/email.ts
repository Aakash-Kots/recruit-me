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
}
