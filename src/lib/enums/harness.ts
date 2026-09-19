// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What a harness HMAC token authorizes: pushing telemetry, or exchanging for a push token at setup. */
export enum HarnessTokenPurpose {
  Push = "push",
  Setup = "setup",
}
