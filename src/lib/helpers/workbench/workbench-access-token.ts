import { WORKBENCH_ACCESS_TOKEN_TTL_MS } from "@/lib/constants/workbench";
import {
  workbenchAccessTokenPayloadSchema,
  type WorkbenchAccessTokenPayload,
} from "@/lib/schemas";
import type {
  MintedWorkbenchAccessToken,
  MintWorkbenchAccessTokenInput,
  VerifyWorkbenchAccessTokenInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Web Crypto rather than node:crypto because this module is imported by the
// Next app, the Hono server, and the bundled daemon alike.
const ACCESS_TOKEN_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;

/** Bumped when the payload or the signing input changes shape. */
const ACCESS_TOKEN_VERSION = "v1";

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

async function importAccessKey(accessSecret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(accessSecret),
    ACCESS_TOKEN_ALGORITHM,
    false,
    ["sign", "verify"],
  );
}

// /////////////////////////////////////////////
/* Access token */
// /////////////////////////////////////////////

// Signed with the sandbox's derived secret, not the root one, so a token that
// leaks unlocks exactly one box and only until it expires.
/** Mint the short-lived credential the browser presents at the socket upgrade. */
export async function mintWorkbenchAccessToken({
  assessmentId,
  sandboxId,
  userId,
  accessSecret,
}: MintWorkbenchAccessTokenInput): Promise<MintedWorkbenchAccessToken> {
  const payload: WorkbenchAccessTokenPayload = {
    assessmentId,
    sandboxId,
    userId,
    expiresAt: Date.now() + WORKBENCH_ACCESS_TOKEN_TTL_MS,
  };
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    ACCESS_TOKEN_ALGORITHM,
    await importAccessKey(accessSecret),
    new TextEncoder().encode(`${ACCESS_TOKEN_VERSION}.${encodedPayload}`),
  );

  return {
    token: `${ACCESS_TOKEN_VERSION}.${encodedPayload}.${toBase64Url(new Uint8Array(signature))}`,
    expiresAt: payload.expiresAt,
  };
}

// Null on every failure rather than a thrown error, so a caller cannot leak
// which of the checks a forged token failed. `subtle.verify` is constant-time.
/** The claims of a token that is well-formed, correctly signed, and unexpired. */
export async function verifyWorkbenchAccessToken({
  token,
  accessSecret,
}: VerifyWorkbenchAccessTokenInput): Promise<WorkbenchAccessTokenPayload | null> {
  const [version, encodedPayload, encodedSignature] = token.split(".");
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
      await importAccessKey(accessSecret),
      fromBase64Url(encodedSignature),
      new TextEncoder().encode(`${ACCESS_TOKEN_VERSION}.${encodedPayload}`),
    );
    if (!isSigned) return null;

    const parsed = workbenchAccessTokenPayloadSchema.safeParse(
      JSON.parse(new TextDecoder().decode(fromBase64Url(encodedPayload))),
    );
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null;

    return parsed.data;
  } catch {
    return null;
  }
}
