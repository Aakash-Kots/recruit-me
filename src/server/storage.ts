import { createClient } from "@supabase/supabase-js";
import { env } from "@/env";
import {
  StorageObjectError,
  StorageObjectNotFoundError,
} from "@/lib/errors/storage";
import type { SignedObjectUpload } from "@/lib/types/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignedUploadOptions = {
  /** Let the URL overwrite an object already at the key, so a retried upload can land. */
  upsert: boolean;
};

type ListObjectFoldersOptions = {
  limit: number;
  offset: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUCKET = env.SUPABASE_STORAGE_BUCKET;

// Supabase refuses a larger remove, and pages a listing at this size by default.
const STORAGE_BATCH_SIZE = 1_000;

// /////////////////////////////////////////////
/* Storage */
// /////////////////////////////////////////////

// Not `server-only`: that package throws outside a react-server condition, which
// would crash the Hono worker. This guard replaces it for client imports.
if (typeof window !== "undefined") {
  throw new Error("src/server/storage.ts must not be imported by client code");
}

// Service-role client, so it bypasses RLS entirely. Every caller is responsible
// for proving ownership before it reaches any function below.
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/** Upload bytes (resume, screenshot, video) and return the storage key. */
export async function uploadObject(input: {
  key: string;
  body: ArrayBuffer | Uint8Array | Blob;
  contentType?: string;
}): Promise<string> {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(input.key, input.body, {
      contentType: input.contentType,
      upsert: true,
    });
  if (error) throw new StorageObjectError(error.message);
  return input.key;
}

/**
 * Mint a one-shot URL the browser can PUT to. Keeps large uploads off the web
 * server, which cannot buffer them within its request body limit anyway.
 */
export async function createSignedUploadUrl(
  key: string,
  options?: SignedUploadOptions,
): Promise<SignedObjectUpload> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUploadUrl(key, options);
  if (error) throw new StorageObjectError(error.message);
  return { key, uploadUrl: data.signedUrl };
}

/** Create a time-limited signed URL for a stored object. */
export async function createSignedUrl(
  key: string,
  expiresInSeconds: number,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(key, expiresInSeconds);
  if (error) throw new StorageObjectError(error.message);
  return data.signedUrl;
}

/** Sign many stored objects in one request, keyed by storage key. */
export async function createSignedUrls(
  keys: readonly string[],
  expiresInSeconds: number,
): Promise<Record<string, string>> {
  if (keys.length === 0) return {};
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls([...keys], expiresInSeconds);
  if (error) throw new StorageObjectError(error.message);

  return Object.fromEntries(
    data.flatMap((entry) =>
      entry.path !== null && entry.signedUrl !== null
        ? [[entry.path, entry.signedUrl]]
        : [],
    ),
  );
}

/** Read a stored object's bytes. */
export async function downloadObject(key: string): Promise<Uint8Array<ArrayBuffer>> {
  const { data, error } = await supabase.storage.from(BUCKET).download(key);
  if (error) throw new StorageObjectNotFoundError(error.message);
  return new Uint8Array(await data.arrayBuffer());
}

/** Read a stored object's true byte size, which the client cannot influence. */
export async function getObjectByteSize(key: string): Promise<number> {
  const separator = key.lastIndexOf("/");
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(key.slice(0, separator), { search: key.slice(separator + 1) });
  if (error) throw new StorageObjectError(error.message);

  const size = data[0]?.metadata?.size;
  if (typeof size !== "number") {
    throw new StorageObjectNotFoundError(`No stored object at ${key}`);
  }
  return size;
}

/** Delete a stored object, for retention and deletion requests. */
export async function removeObject(key: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([key]);
  if (error) throw new StorageObjectError(error.message);
}

// A key already gone is not an error, so a retried delete settles cleanly.
/** Delete many stored objects, in batches the storage API accepts. */
export async function removeObjects(keys: readonly string[]): Promise<void> {
  for (let offset = 0; offset < keys.length; offset += STORAGE_BATCH_SIZE) {
    const { error } = await supabase.storage
      .from(BUCKET)
      .remove(keys.slice(offset, offset + STORAGE_BATCH_SIZE));
    if (error) throw new StorageObjectError(error.message);
  }
}

// Storage has no real folders: an entry without an id is a key prefix.
/** The names of the folders directly under a prefix, one page at a time. */
export async function listObjectFolders(
  prefix: string,
  { limit, offset }: ListObjectFoldersOptions,
): Promise<string[]> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(prefix, { limit, offset, sortBy: { column: "name", order: "asc" } });
  if (error) throw new StorageObjectError(error.message);
  return data.filter((entry) => entry.id === null).map((entry) => entry.name);
}

/** Every object key under a prefix, walking its folders to any depth. */
export async function listObjectPaths(
  prefix: string,
  offset = 0,
): Promise<string[]> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(prefix, {
      limit: STORAGE_BATCH_SIZE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
  if (error) throw new StorageObjectError(error.message);

  const onThisPage = await Promise.all(
    data.map((entry) => {
      const path = `${prefix}/${entry.name}`;
      return entry.id === null ? listObjectPaths(path) : [path];
    }),
  );
  const onLaterPages =
    data.length < STORAGE_BATCH_SIZE
      ? []
      : await listObjectPaths(prefix, offset + STORAGE_BATCH_SIZE);
  return [...onThisPage.flat(), ...onLaterPages];
}
