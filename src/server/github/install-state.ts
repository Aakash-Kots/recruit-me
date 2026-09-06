import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  GITHUB_INSTALL_STATE_TTL_SECONDS,
  GITHUB_INSTALL_STATE_VERSION,
} from "@/lib/constants/github-app";
import type { GithubInstallState } from "@/lib/types/github-app";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignGithubInstallStateInput = {
  organizationId: string;
  userId: string;
};

type SignedInstallState = {
  state: string;
  /** Also written to a cookie, which is what makes the state single-use. */
  nonce: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sign(payload: string): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(payload)
    .digest("base64url");
}

function toInstallState(value: unknown): GithubInstallState | null {
  if (typeof value !== "object" || value === null) return null;

  const version = Reflect.get(value, "version");
  const organizationId = Reflect.get(value, "organizationId");
  const userId = Reflect.get(value, "userId");
  const nonce = Reflect.get(value, "nonce");
  const expiresAt = Reflect.get(value, "expiresAt");

  if (version !== GITHUB_INSTALL_STATE_VERSION) return null;
  if (typeof organizationId !== "string" || organizationId === "") return null;
  if (typeof userId !== "string" || userId === "") return null;
  if (typeof nonce !== "string" || nonce === "") return null;
  if (typeof expiresAt !== "number") return null;

  return { version, organizationId, userId, nonce, expiresAt };
}

// /////////////////////////////////////////////
/* Install state */
// /////////////////////////////////////////////

// The state is what binds a GitHub installation to a workspace across a redirect
// the platform does not control, so it is signed rather than merely opaque. It
// is not on its own proof of ownership — the callback also proves the returning
// person administers the installation.
/** Sign the workspace and actor into a `state` GitHub will hand back. */
export function signGithubInstallState({
  organizationId,
  userId,
}: SignGithubInstallStateInput): SignedInstallState {
  const nonce = randomUUID();
  const state: GithubInstallState = {
    version: GITHUB_INSTALL_STATE_VERSION,
    organizationId,
    userId,
    nonce,
    expiresAt: Date.now() + GITHUB_INSTALL_STATE_TTL_SECONDS * 1_000,
  };

  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return { state: `${payload}.${sign(payload)}`, nonce };
}

/** The payload of a `state`, or null when it is forged, malformed, or expired. */
export function verifyGithubInstallState(
  state: string,
): GithubInstallState | null {
  const [payload, signature] = state.split(".");
  if (payload === undefined || signature === undefined) return null;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  // timingSafeEqual throws rather than returning false on a length mismatch,
  // and a truncated signature is the shape an attacker probes with first.
  if (expected.length !== received.length) return null;
  if (!timingSafeEqual(expected, received)) return null;

  try {
    const parsed = toInstallState(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    if (parsed === null || parsed.expiresAt <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}
