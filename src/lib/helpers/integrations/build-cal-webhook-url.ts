import { CAL_WEBHOOK_PATH } from "@/lib/constants/integrations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCalWebhookUrlInput = {
  /** Where the Hono server answers, which is not where the web app is served. */
  apiBaseUrl: string;
  endpointToken: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Built here rather than in the service so no service has to read env: the
// panel already knows the public API base and the token is all it is missing.
/** The URL a workspace pastes into Cal.com's webhook settings. */
export function buildCalWebhookUrl({
  apiBaseUrl,
  endpointToken,
}: BuildCalWebhookUrlInput): string {
  return new URL(
    `${CAL_WEBHOOK_PATH}/${endpointToken}`,
    apiBaseUrl,
  ).toString();
}
