// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// JSON.stringify never emits a raw newline, so a payload can never forge the
// blank line that terminates a frame. Sending anything else on `data:` would
// need escaping here instead.
/** Render one event and its payload as a single SSE frame. */
export function encodeEventStreamFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data) ?? "null"}\n\n`;
}
