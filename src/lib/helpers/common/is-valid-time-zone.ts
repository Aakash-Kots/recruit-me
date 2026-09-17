// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// `Intl.supportedValuesOf("timeZone")` omits aliases such as `Asia/Calcutta` that
// browsers still report, so validity is checked by construction instead.
/** Whether the runtime can format dates in this IANA time zone. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
