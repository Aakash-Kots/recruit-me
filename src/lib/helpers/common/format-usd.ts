// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A dollar amount as "$4.20". */
export function formatUsd(amountUsd: number): string {
  return USD_FORMATTER.format(amountUsd);
}
