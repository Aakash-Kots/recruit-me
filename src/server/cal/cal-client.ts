import type { CalWebhookEvent } from "@/lib/enums/cal";
import {
  IntegrationCredentialsInvalidError,
  IntegrationResourceMissingError,
  IntegrationScopeError,
  IntegrationUnavailableError,
} from "@/lib/errors/integrations";
import { toCalEventTypeOptions } from "@/lib/helpers/integrations/to-cal-event-type-options";
import type { CalWebhook } from "@/lib/schemas";
import type { CalEventTypeOption } from "@/lib/types/integrations";
import {
  calAccountResponseSchema,
  calBookingListResponseSchema,
  calEventTypeListResponseSchema,
  calWebhookListResponseSchema,
  calWebhookResponseSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CalAccount = {
  /** Cal.com's own user id, as a string so it never loses precision. */
  externalAccountId: string;
  /** Username where there is one, email otherwise; only ever shown, never matched. */
  label: string;
};

type CalWebhookInput = {
  apiKey: string;
  subscriberUrl: string;
  triggers: readonly CalWebhookEvent[];
  secret: string;
};

type CalWebhookUpdateInput = CalWebhookInput & {
  webhookId: string;
};

type CalBookingSummary = {
  uid: string;
  status: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// v1 is decommissioned — it answers every request with 410 — so a personal API
// key authenticates as a bearer token against v2. Endpoints that are versioned
// also want a `cal-api-version` header; /me is not one of them.
const CAL_API_BASE_URL = "https://api.cal.com/v2";

// Long enough for a cold Cal.com response, short enough that a connect form
// does not hang on a provider outage.
const REQUEST_TIMEOUT_MS = 10_000;

// Today's default, but 2026-07-27 exists and a default that moves would reshape
// the payload under a parser built for the older envelope.
const CAL_WEBHOOK_PAYLOAD_VERSION = "2021-10-20";

// Unlike /me and /webhooks, the bookings endpoint is versioned and answers 400
// without this.
const CAL_BOOKINGS_API_VERSION = "2024-08-13";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Duck-typed on the status rather than on a thrown SDK error: there is no
// Cal.com SDK here, and fetch only throws for transport failures.
/** Translate a Cal.com response status into the domain error it means. */
function toCalRestError(status: number): Error {
  if (status === 401) return new IntegrationCredentialsInvalidError();
  // Separated from 401 so provisioning can fall back to manual setup on a
  // narrow key without also swallowing a genuinely bad one.
  if (status === 403) return new IntegrationScopeError();
  if (status === 404) return new IntegrationResourceMissingError();

  return new IntegrationUnavailableError(`Cal.com returned ${status}`);
}

/** The request body a create or update sends, identical for both. */
function toCalWebhookBody(input: CalWebhookInput): Record<string, unknown> {
  return {
    subscriberUrl: input.subscriberUrl,
    triggers: [...input.triggers],
    secret: input.secret,
    active: true,
    payloadTemplate: null,
    version: CAL_WEBHOOK_PAYLOAD_VERSION,
  };
}

/** Read one webhook out of a create, update or read response. */
function parseCalWebhook(payload: unknown): CalWebhook {
  const parsed = calWebhookResponseSchema.safeParse(payload);

  if (!parsed.success) {
    throw new IntegrationUnavailableError(
      "Cal.com returned a webhook in a shape this cannot read",
    );
  }

  return parsed.data.data;
}

async function requestCal(input: {
  path: string;
  apiKey: string;
  method?: string;
  body?: unknown;
  apiVersion?: string;
}): Promise<unknown> {
  const response = await fetch(`${CAL_API_BASE_URL}${input.path}`, {
    method: input.method ?? "GET",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${input.apiKey}`,
      ...(input.body === undefined
        ? {}
        : { "content-type": "application/json" }),
      ...(input.apiVersion === undefined
        ? {}
        : { "cal-api-version": input.apiVersion }),
    },
    body: input.body === undefined ? undefined : JSON.stringify(input.body),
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

  const { id, username, email } = parsed.data.data;

  return {
    externalAccountId: String(id),
    label: username || email || String(id),
  };
}

// The webhook endpoints are the whole reason provisioning exists: an operator
// who never sees the secret cannot let it drift out of sync with ours.
/** Every webhook on the account the key belongs to. */
export async function listCalWebhooks(apiKey: string): Promise<CalWebhook[]> {
  const parsed = calWebhookListResponseSchema.safeParse(
    await requestCal({ path: "/webhooks", apiKey }),
  );

  if (!parsed.success) {
    throw new IntegrationUnavailableError(
      "Cal.com returned webhooks in a shape this cannot read",
    );
  }

  return parsed.data.data;
}

/** Register a webhook on the connected account and return it. */
export async function createCalWebhook(
  input: CalWebhookInput,
): Promise<CalWebhook> {
  return parseCalWebhook(
    await requestCal({
      path: "/webhooks",
      apiKey: input.apiKey,
      method: "POST",
      body: toCalWebhookBody(input),
    }),
  );
}

/** Point an existing webhook at our URL, triggers and secret. */
export async function updateCalWebhook(
  input: CalWebhookUpdateInput,
): Promise<CalWebhook> {
  return parseCalWebhook(
    await requestCal({
      path: `/webhooks/${input.webhookId}`,
      apiKey: input.apiKey,
      method: "PATCH",
      body: toCalWebhookBody(input),
    }),
  );
}

// A 404 is success: someone removed it by hand and the desired end state is
// reached either way, so disconnect must not fail on it.
/** Remove a webhook, treating an already-absent one as done. */
export async function deleteCalWebhook(input: {
  apiKey: string;
  webhookId: string;
}): Promise<void> {
  try {
    await requestCal({
      path: `/webhooks/${input.webhookId}`,
      apiKey: input.apiKey,
      method: "DELETE",
    });
  } catch (error) {
    if (error instanceof IntegrationResourceMissingError) return;
    throw error;
  }
}

/** The bookable links on the connected account, for the call-link picker. */
export async function listCalEventTypes(
  apiKey: string,
): Promise<CalEventTypeOption[]> {
  const parsed = calEventTypeListResponseSchema.safeParse(
    await requestCal({ path: "/event-types", apiKey }),
  );

  if (!parsed.success) {
    throw new IntegrationUnavailableError(
      "Cal.com returned event types in a shape this cannot read",
    );
  }

  return toCalEventTypeOptions(parsed.data.data.eventTypeGroups);
}

/** Booking uids and statuses, for reconciling against call rows. */
export async function listCalBookings(
  apiKey: string,
): Promise<CalBookingSummary[]> {
  const parsed = calBookingListResponseSchema.safeParse(
    await requestCal({
      path: "/bookings",
      apiKey,
      apiVersion: CAL_BOOKINGS_API_VERSION,
    }),
  );

  if (!parsed.success) {
    throw new IntegrationUnavailableError(
      "Cal.com returned bookings in a shape this cannot read",
    );
  }

  return parsed.data.data.map((booking) => ({
    uid: booking.uid,
    status: booking.status ?? null,
  }));
}
