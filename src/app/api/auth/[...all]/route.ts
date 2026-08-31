import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth-config";

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Better Auth handler for the web origin. Mobile/other clients use the Hono
// server's auth route instead.
export const { GET, POST } = toNextJsHandler(auth);
