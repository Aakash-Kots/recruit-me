// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Error envelope returned by every Hono route on failure. */
export type ApiError = {
  code: string;
  message: string;
};

/** Result returned by every server action wrapped in createAuthenticatedAction. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };
