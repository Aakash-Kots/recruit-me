import { eq } from "drizzle-orm";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  SIGN_IN_LINK_RATE_LIMIT,
  SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import {
  SignInLinkAccountNotFoundError,
  SignInLinkRateLimitError,
} from "@/lib/errors/auth";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import { normalizeEmailAddress } from "@/lib/helpers/auth/normalize-email-address";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import type { SignInLinkRequestInput } from "@/lib/schemas";
import { auth } from "@/server/auth-config";
import { db } from "@/server/db/client";
import { user } from "@/server/db/schema";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Keyed on the email, not the caller, so every entry point that issues a link
// draws on one budget per address.
const signInLinkRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "sign-in-link",
  points: SIGN_IN_LINK_RATE_LIMIT,
  duration: SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: SIGN_IN_LINK_RATE_LIMIT,
    duration: SIGN_IN_LINK_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Issue and email a sign-in link to an existing account, throwing for an unknown email. */
export async function requestSignInLink({
  email,
  callbackPath,
}: SignInLinkRequestInput): Promise<void> {
  const normalizedEmail = normalizeEmailAddress(email);
  const safeCallbackPath = resolveSafeCallbackPath(callbackPath);

  try {
    await signInLinkRateLimiter.consume(normalizedEmail);
  } catch (error) {
    // Consumed before the lookup, so probing unknown emails spends the budget
    // too. Only a spent budget is a rate limit.
    if (error instanceof RateLimiterRes) throw new SignInLinkRateLimitError();
    throw error;
  }

  // Looked up before issuing, so an unknown email leaves no orphan verification row.
  const [existingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, normalizedEmail))
    .limit(1);
  if (!existingUser) throw new SignInLinkAccountNotFoundError();

  await auth.api.signInMagicLink({
    body: {
      email: normalizedEmail,
      callbackURL: safeCallbackPath,
      errorCallbackURL: buildAuthRouteHref({
        route: AppRoute.Login,
        callbackPath: safeCallbackPath,
      }),
    },
    // The endpoint requires a headers object but reads none for issuance.
    headers: new Headers(),
  });
}
