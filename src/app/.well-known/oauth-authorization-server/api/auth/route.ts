import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/server/auth-config";

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// RFC 8414 inserts the issuer's path after the well-known segment, and the
// issuer is the auth base path, so MCP hosts look for the metadata here.
/** Authorization server metadata MCP hosts discover before registering. */
export const GET = oauthProviderAuthServerMetadata(auth);
