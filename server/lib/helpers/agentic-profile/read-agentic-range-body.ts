import { gunzipSync } from "node:zlib";
import type { Context } from "hono";
import { AGENTIC_RANGE_BODY_LIMIT_BYTES } from "@/lib/constants/agentic-profile";
import {
  AgenticRangeInvalidError,
  AgenticRangeTooLargeError,
} from "@/lib/errors/agentic-profile";
import { agenticRangeUploadSchema, type AgenticRangeUpload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What gunzip throws when inflating would pass `maxOutputLength`, in Node and Bun alike.
const INFLATED_TOO_LARGE_CODE = "ERR_BUFFER_TOO_LARGE";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function inflateRangeBody(compressed: Buffer): Buffer {
  try {
    return gunzipSync(compressed, { maxOutputLength: AGENTIC_RANGE_BODY_LIMIT_BYTES });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === INFLATED_TOO_LARGE_CODE) {
      throw new AgenticRangeTooLargeError();
    }
    throw new AgenticRangeInvalidError("This transcript range is not valid gzip");
  }
}

// Hono neither inflates request bodies nor lets zValidator see an inflated one, so
// the route reads the bytes itself: bodyLimit caps the wire size, this caps the inflated size.
/** Read a range upload body, gzipped or plain, and validate it against the range schema. */
export async function readAgenticRangeBody(c: Context): Promise<AgenticRangeUpload> {
  const received = Buffer.from(await c.req.arrayBuffer());
  const body =
    c.req.header("Content-Encoding")?.toLowerCase() === "gzip"
      ? inflateRangeBody(received)
      : received;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body.toString("utf8"));
  } catch {
    throw new AgenticRangeInvalidError("This transcript range is not valid JSON");
  }

  const parsed = agenticRangeUploadSchema.safeParse(parsedJson);
  if (!parsed.success) throw new AgenticRangeInvalidError();
  return parsed.data;
}
