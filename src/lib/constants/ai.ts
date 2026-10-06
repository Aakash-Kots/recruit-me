// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The tool result the model sees when its call's arguments did not parse as JSON. */
export const TOOL_ARGUMENTS_NOT_JSON_MESSAGE = "Arguments were not valid JSON";

/** The start of the tool result the model sees when its arguments failed the tool's schema. */
export const TOOL_INVALID_ARGUMENTS_PREFIX = "Invalid arguments: ";

// The model's own malformed calls, which it corrects on its next call; a UI can hide
// them by matching these, since the tool loop builds both messages from them.
/** The starts of every tool error caused by the model's arguments rather than the tool. */
export const TOOL_ARGUMENT_ERROR_PREFIXES: readonly string[] = [
  TOOL_ARGUMENTS_NOT_JSON_MESSAGE,
  TOOL_INVALID_ARGUMENTS_PREFIX,
];
