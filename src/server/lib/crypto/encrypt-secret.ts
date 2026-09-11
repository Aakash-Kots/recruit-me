import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The version prefixes every sealed value so a future key rotation can add `v2`
// while `decryptSecret` still opens rows sealed with the current key.
const CURRENT_VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH_BYTES = 32;
const IV_LENGTH_BYTES = 12;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Decoded once at module load so a mis-sized key fails at boot rather than at
// the first encrypt, which could be long after deploy.
function loadKey(): Buffer {
  const key = Buffer.from(env.INTEGRATION_ENCRYPTION_KEY, "base64");
  if (key.length !== KEY_LENGTH_BYTES) {
    throw new Error(
      `INTEGRATION_ENCRYPTION_KEY must decode to ${KEY_LENGTH_BYTES} bytes, got ${key.length}`,
    );
  }
  return key;
}

const key = loadKey();

// /////////////////////////////////////////////
/* Crypto */
// /////////////////////////////////////////////

/** Seal a plaintext secret as `v1.<iv>.<ciphertext>.<tag>`, all base64url. */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    CURRENT_VERSION,
    iv.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url"),
  ].join(".");
}

// GCM is chosen over CBC so a tampered ciphertext fails authentication here
// rather than decrypting to garbage plaintext.
/** Open a sealed secret, selecting the key by its version prefix. */
export function decryptSecret(sealed: string): string {
  const [version, iv, ciphertext, tag] = sealed.split(".");
  if (version !== CURRENT_VERSION) {
    throw new Error(`Unknown sealed-secret version: ${version}`);
  }
  if (iv === undefined || ciphertext === undefined || tag === undefined) {
    throw new Error("Malformed sealed secret");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
