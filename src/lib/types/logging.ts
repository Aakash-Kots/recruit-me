// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** An unknown thrown value, reduced to what a log line may safely carry. */
export type LoggableErrorSummary = {
  name: string;
  code: string | null;
};
