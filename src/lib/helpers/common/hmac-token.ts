import type { ZodType } from "zod/v4";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Every token payload carries its own expiry, checked here so no caller has to
// remember to; the generic is constrained to shapes that provide it.
type HmacTokenClaims = { expiresAt: number };

type SignHmacTokenInput<TPayload extends HmacTokenClaims> = {
  payload: TPayload;
  accessSecret: string;
};

type VerifyHmacTokenInput<TPayload extends HmacTokenClaims> = {
  token: string;
  accessSecret: string;
  schema: ZodType<TPayload>;
};

type DecodeUnverifiedHmacPayloadInput<TPayload extends HmacTokenClaims> = {
  token: string;
  schema: ZodType<TPayload>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Web Crypto rather than node:crypto because this module is imported by the
// Next app, the Hono server, and the bundled daemon alike.
const HMAC_TOKEN_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;

/** Bumped when the payload encoding or the signing input changes shape. */
const HMAC_TOKEN_VERSION = "v1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));

  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function importHmacKey(accessSecret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(accessSecret),
    HMAC_TOKEN_ALGORITHM,
    false,
    ["sign", "verify"],
  );
}

// /////////////////////////////////////////////
/* Token */
// /////////////////////////////////////////////

// The signing input is `${version}.${encodedPayload}`, so a token minted under
// one version can never verify under another even with the same secret.
/** Sign a payload into a `v1.<payload>.<sig>` token with the caller's secret. */
export async function signHmacToken<TPayload extends HmacTokenClaims>({
  payload,
  accessSecret,
}: SignHmacTokenInput<TPayload>): Promise<string> {
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    HMAC_TOKEN_ALGORITHM,
    await importHmacKey(accessSecret),
    new TextEncoder().encode(`${HMAC_TOKEN_VERSION}.${encodedPayload}`),
  );

  return `${HMAC_TOKEN_VERSION}.${encodedPayload}.${toBase64Url(new Uint8Array(signature))}`;
}

// Null on every failure rather than a thrown error, so a caller cannot leak
// which of the checks a forged token failed. `subtle.verify` is constant-time.
/** The claims of a token that is well-formed, correctly signed, and unexpired. */
export async function verifyHmacToken<TPayload extends HmacTokenClaims>({
  token,
  accessSecret,
  schema,
}: VerifyHmacTokenInput<TPayload>): Promise<TPayload | null> {
  const [version, encodedPayload, encodedSignature] = token.split(".");
  if (
    version !== HMAC_TOKEN_VERSION ||
    encodedPayload === undefined ||
    encodedSignature === undefined
  ) {
    return null;
  }

  try {
    const isSigned = await crypto.subtle.verify(
      HMAC_TOKEN_ALGORITHM,
      await importHmacKey(accessSecret),
      fromBase64Url(encodedSignature),
      new TextEncoder().encode(`${HMAC_TOKEN_VERSION}.${encodedPayload}`),
    );
    if (!isSigned) return null;

    const parsed = schema.safeParse(
      JSON.parse(new TextDecoder().decode(fromBase64Url(encodedPayload))),
    );
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null;

    return parsed.data;
  } catch {
    return null;
  }
}

// The signature is NOT checked here: this only reads a claim needed to pick the
// secret the full verify runs under. A forged payload still fails that verify.
/** A token's schema-valid claims without verifying its signature or expiry. */
export function decodeUnverifiedHmacPayload<TPayload extends HmacTokenClaims>({
  token,
  schema,
}: DecodeUnverifiedHmacPayloadInput<TPayload>): TPayload | null {
  const [version, encodedPayload] = token.split(".");
  if (version !== HMAC_TOKEN_VERSION || encodedPayload === undefined) {
    return null;
  }

  try {
    const parsed = schema.safeParse(
      JSON.parse(new TextDecoder().decode(fromBase64Url(encodedPayload))),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
