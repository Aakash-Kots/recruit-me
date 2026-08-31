import { hc } from "hono/client";
import type { AppType } from "../../server/index";

// /////////////////////////////////////////////
/* API client */
// /////////////////////////////////////////////

/** End-to-end typed client for the standalone Hono API server. */
export const apiClient = hc<AppType>(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
);
