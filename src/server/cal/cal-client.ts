import {
  IntegrationCredentialsInvalidError,
  IntegrationUnavailableError,
} from "@/lib/errors/integrations";
import { calAccountResponseSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CalAccount = {
  /** Cal.com's own user id, as a string so it never loses precision. */
  externalAccountId: string;
  /** Username where there is one, email otherwise; only ever shown, never matched. */
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// v1 rather than v2 because a personal API key authenticates against it with a
// query parameter; v2 is the Platform API and wants a bearer token plus a
// version header. One constant, so moving is a one-line change.
const CAL_API_BASE_URL = "https://api.cal.com/v1";

// Long enough for a cold Cal.com response, short enough that a connect form
// does not hang on a provider outage.
const REQUEST_TIMEOUT_MS = 10_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Duck-typed on the status rather than on a thrown SDK error: there is no
// Cal.com SDK here, and fetch only throws for transport failures.
/** Translate a Cal.com response status into the domain error it means. */
function toCalRestError(status: number): Error {
  if (status === 401 || status === 403) {
    return new IntegrationCredentialsInvalidError();
  }

  return new IntegrationUnavailableError(`Cal.com returned ${status}`);
}

async function requestCal(input: {
  path: string;
  apiKey: string;
}): Promise<unknown> {
  const url = new URL(`${CAL_API_BASE_URL}${input.path}`);
  url.searchParams.set("apiKey", input.apiKey);

  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((error: unknown) => {
    throw new IntegrationUnavailableError(
      error instanceof Error ? error.message : "Cal.com is unreachable",
    );
  });

  if (!response.ok) throw toCalRestError(response.status);

  return response.json();
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The only call the connect flow makes: it proves the key works and returns
// something an admin can recognise the account by. Nothing here can carry the
// key back out — CalAccount has no field it would fit in.
/** Check a Cal.com API key and read back whose account it is. */
export async function readCalAccount(apiKey: string): Promise<CalAccount> {
  const parsed = calAccountResponseSchema.safeParse(
    await requestCal({ path: "/me", apiKey }),
  );

  if (!parsed.success) {
    throw new IntegrationCredentialsInvalidError(
      "Cal.com accepted the key but did not say whose account it is",
    );
  }

  const { id, username, email } = parsed.data.user;

  return {
    externalAccountId: String(id),
    label: username || email || String(id),
  };
}
