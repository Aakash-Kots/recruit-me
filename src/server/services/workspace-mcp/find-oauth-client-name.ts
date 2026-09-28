import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { oauthClient } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindOAuthClientNameInput = {
  clientId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Self-reported at dynamic registration, so pages show it beside the redirect
// host rather than as proof of who is asking.
/** The name an enabled OAuth client registered with, or null when it gave none or is unknown. */
export async function findOAuthClientName({
  clientId,
  database = db,
}: FindOAuthClientNameInput): Promise<string | null> {
  const [client] = await database
    .select({ name: oauthClient.name, disabled: oauthClient.disabled })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);
  return client && !client.disabled ? client.name : null;
}
