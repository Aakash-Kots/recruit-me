// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// The values double as the input `name` attributes, so what FormData yields
// lines up with the schema keys without a translation table in between.
/** One field the auth form asks for. */
export enum AuthFormFieldName {
  Name = "name",
  Email = "email",
  Password = "password",
}

/** Whether one field's value passed its flow's schema. */
export enum AuthFormFieldOutcomeKind {
  Invalid = "invalid",
  Valid = "valid",
}

/** Everything that can change the auth form's flow state. */
export enum AuthFormDispatchKind {
  /** Move from one flow straight into another, in place. */
  SwitchMode = "switch_mode",
  ValidateField = "validate_field",
}
