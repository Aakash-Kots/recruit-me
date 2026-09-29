import { createInterface } from "node:readline/promises";

// /////////////////////////////////////////////
/* Prompts */
// /////////////////////////////////////////////

// A fresh interface per question, closed straight after, so stdin never keeps
// the process alive once the command is done.
/** Ask one question on the terminal and return the trimmed answer. */
export async function askQuestion(prompt: string): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await terminal.question(prompt)).trim();
  } finally {
    terminal.close();
  }
}

/** Ask a yes/no question, where anything but a yes is a no. */
export async function askYesNo(prompt: string): Promise<boolean> {
  return /^y(es)?$/i.test(await askQuestion(`${prompt} [y/N] `));
}
