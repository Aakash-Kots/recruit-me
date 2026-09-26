// /////////////////////////////////////////////
/* Reader */
// /////////////////////////////////////////////

/** Read all of stdin as a UTF-8 string once the writer closes it. */
export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks).toString("utf8");
}
