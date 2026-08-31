import "server-only";
import { createClient } from "@supabase/supabase-js";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET ?? "recruit-me";

// /////////////////////////////////////////////
/* Storage */
// /////////////////////////////////////////////

// Service-role client — server-only. Never import this from src/lib/.
const supabase = createClient(
  process.env.SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  { auth: { persistSession: false } },
);

/** Upload bytes (resume, screenshot, video) and return the storage key. */
export async function uploadObject(args: {
  key: string;
  body: ArrayBuffer | Uint8Array | Blob;
  contentType?: string;
}): Promise<string> {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(args.key, args.body, {
      contentType: args.contentType,
      upsert: true,
    });
  if (error) throw error;
  return args.key;
}

/** Create a time-limited signed URL for a stored object. */
export async function createSignedUrl(
  key: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(key, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}
