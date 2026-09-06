import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/env";
import { SecretDecryptionError } from "@/lib/errors/integrations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALGORITHM = "aes-256-gcm";

/** GCM's standard nonce length; 12 bytes is what every implementation assumes. */
const IV_BYTES = 12;

const AUTH_TAG_BYTES = 16;

const KEY_BYTES = 32;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Decoded lazily rather than at module scope, for the same reason the GitHub
// App key is: `next build` collects page data with SKIP_ENV_VALIDATION set.
let encryptionKey: Buffer | null = null;

function readEncryptionKey(): Buffer {
  if (encryptionKey !== null) return encryptionKey;

  const decoded = Buffer.from(env.INTEGRATION_ENCRYPTION_KEY, "base64");
  // A key of the wrong length fails inside createCipheriv with a message that
  // says nothing about which variable is wrong, so it is caught here instead.
  if (decoded.length !== KEY_BYTES) {
    throw new SecretDecryptionError(
      "INTEGRATION_ENCRYPTION_KEY must be 32 bytes, base64-encoded",
    );
  }

  encryptionKey = decoded;
  return decoded;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// iv | ciphertext | tag in one base64 string, so a credential is one text
// column and rotating the key is one pass over one field.
/** Encrypt a third-party credential for storage. */
export function sealSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, readEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  return Buffer.concat([iv, ciphertext, cipher.getAuthTag()]).toString(
    "base64",
  );
}

// GCM authenticates, so a tampered or truncated value throws here rather than
// decrypting to plausible junk a caller would go on to send to Cal.com.
/** Decrypt a stored credential, throwing if it was tampered with or unreadable. */
export function openSecret(sealed: string): string {
  const raw = Buffer.from(sealed, "base64");
  if (raw.length <= IV_BYTES + AUTH_TAG_BYTES) {
    throw new SecretDecryptionError();
  }

  const iv = raw.subarray(0, IV_BYTES);
  const ciphertext = raw.subarray(IV_BYTES, raw.length - AUTH_TAG_BYTES);
  const authTag = raw.subarray(raw.length - AUTH_TAG_BYTES);
  // Read outside the catch: a misconfigured key is an operator problem with its
  // own message, not a tampered value, and the two must not be conflated.
  const key = readEncryptionKey();

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new SecretDecryptionError();
  }
}
