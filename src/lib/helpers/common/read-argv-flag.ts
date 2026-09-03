// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only the `--flag=value` form. A space-separated value is ambiguous with a
// positional argument, and coercion belongs to the caller, which knows the type
// it wants and can name the error when the value is not one.
/** Read a `--flag=value` argument's value, or null when the flag was not passed. */
export function readArgvFlag(argv: string[], flag: string): string | null {
  const prefix = `${flag}=`;
  const match = argv.find((argument) => argument.startsWith(prefix));

  return match === undefined ? null : match.slice(prefix.length);
}
