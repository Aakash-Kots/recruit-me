// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// The values double as the input `name` attributes, so what FormData yields
// lines up with the schema keys without a translation table in between.
/** One field the terminal asks for. */
export enum AuthTerminalStep {
  Name = "name",
  Email = "email",
  Password = "password",
}

/** Where the terminal is in its opening sequence. */
export enum AuthTerminalPhase {
  /** The welcome is still typing. */
  Booting = "booting",
  /** The welcome finished and no flow has been picked. */
  Choosing = "choosing",
  /** A flow is running and at least one field is on screen. */
  Prompting = "prompting",
}

/** What one answered field turned out to be. */
export enum AuthTerminalStepOutcomeKind {
  Invalid = "invalid",
  Advanced = "advanced",
  /** The last field of the flow, so the form can be submitted. */
  Ready = "ready",
}

/** Everything that can change the auth terminal's state. */
export enum AuthTerminalDispatchKind {
  FinishWelcome = "finish_welcome",
  ChooseMode = "choose_mode",
  /** Move from a running flow straight into another, without the choice screen. */
  SwitchMode = "switch_mode",
  Step = "step",
  /** Abandon the flow and return to the choice, for a mis-clicked button. */
  Back = "back",
}
