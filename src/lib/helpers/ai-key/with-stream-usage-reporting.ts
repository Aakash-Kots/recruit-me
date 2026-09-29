import { readRecord } from "@/lib/helpers/common/read-unknown-field";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A streamed chat completion reports no usage unless asked, and an unreported
// response cannot be metered; the extra final chunk is one every client tolerates.
/** A chat-completions body with `stream_options.include_usage` switched on when it streams. */
export function withStreamUsageReporting(
  body: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  if (body.stream !== true) return { ...body };

  const streamOptions = readRecord(body, "stream_options");
  return {
    ...body,
    stream_options: {
      ...(streamOptions !== null && typeof streamOptions === "object"
        ? streamOptions
        : {}),
      include_usage: true,
    },
  };
}
