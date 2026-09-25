import {
  COPILOT_ACCESS_TOKEN_AUDIENCE,
  COPILOT_ACCESS_TOKEN_TTL_MS,
} from "@/lib/constants/copilot";
import { copilotAccessTokenPayloadSchema } from "@/lib/schemas";
import type { CopilotAccessTokenClaims } from "@/lib/schemas";
import type {
  MintCopilotAccessTokenInput,
  MintedCopilotAccessToken,
  VerifyCopilotAccessTokenInput,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Web Crypto, not node:crypto, so the one module signs in the Next app and verifies
// in the Hono/Bun process without a second implementation.
const ACCESS_TOKEN_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;

// Distinct from other sockets' `v1.` tokens, so one is refused here before its
// signature is even checked. Bumped when the payload or signing input changes shape.
/** The version prefix every copilot token starts with. */
const ACCESS_TOKEN_VERSION = "copilot-v1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Encode bytes as unpadded base64url, safe in a query string. */
function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Decode unpadded base64url back to bytes. */
function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** Import the shared secret as an HMAC signing/verifying key. */
function importAccessKey(accessSecret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(accessSecret),
    ACCESS_TOKEN_ALGORITHM,
    false,
    ["sign", "verify"],
  );
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** Mint a signed `copilot-v1.payload.signature` token scoped to one thread. */
export async function mintCopilotAccessToken(
  input: MintCopilotAccessTokenInput,
): Promise<MintedCopilotAccessToken> {
  const payload: CopilotAccessTokenClaims = {
    aud: COPILOT_ACCESS_TOKEN_AUDIENCE,
    threadId: input.threadId,
    organizationId: input.organizationId,
    userId: input.userId,
    access: input.access,
    expiresAt: Date.now() + COPILOT_ACCESS_TOKEN_TTL_MS,
  };
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    ACCESS_TOKEN_ALGORITHM,
    await importAccessKey(input.accessSecret),
    new TextEncoder().encode(`${ACCESS_TOKEN_VERSION}.${encodedPayload}`),
  );
  return {
    token: `${ACCESS_TOKEN_VERSION}.${encodedPayload}.${toBase64Url(new Uint8Array(signature))}`,
    expiresAt: payload.expiresAt,
  };
}

// Returns null rather than throwing on every rejection — a bad token is an
// expected upgrade outcome the handler maps to a close code, not an error.
/** Verify a token's prefix, signature, audience and expiry, returning its claims or null. */
export async function verifyCopilotAccessToken(
  input: VerifyCopilotAccessTokenInput,
): Promise<CopilotAccessTokenClaims | null> {
  const [version, encodedPayload, encodedSignature] = input.token.split(".");
  if (
    version !== ACCESS_TOKEN_VERSION ||
    encodedPayload === undefined ||
    encodedSignature === undefined
  ) {
    return null;
  }
  try {
    const isSigned = await crypto.subtle.verify(
      ACCESS_TOKEN_ALGORITHM,
      await importAccessKey(input.accessSecret),
      fromBase64Url(encodedSignature),
      new TextEncoder().encode(`${ACCESS_TOKEN_VERSION}.${encodedPayload}`),
    );
    if (!isSigned) return null;
    const parsed = copilotAccessTokenPayloadSchema.safeParse(
      JSON.parse(new TextDecoder().decode(fromBase64Url(encodedPayload))),
    );
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
