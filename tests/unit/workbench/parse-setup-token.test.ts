import { describe, expect, test } from "vitest";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { createRedactingPtyReader } from "@/lib/helpers/workbench/redacting-pty-reader";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOKEN = "sk-ant-oat01-abcdefghijklmnopqrstuvwxyz0123456789";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createRedactingPtyReader", () => {
  test("captures a token that arrives whole and redacts it from the stream", () => {
    const reader = createRedactingPtyReader();
    const emitted = reader.push(`Your token: ${TOKEN}\n`) + reader.flush();

    expect(reader.capturedToken()).toBe(TOKEN);
    expect(emitted).not.toContain(TOKEN);
    expect(emitted).toContain(WORKBENCH_REDACTED_SECRET);
  });

  test("captures a token split across two chunks", () => {
    const reader = createRedactingPtyReader();
    const midpoint = 30;
    const emitted =
      reader.push(`Paste this: ${TOKEN.slice(0, midpoint)}`) +
      reader.push(`${TOKEN.slice(midpoint)}\ndone\n`) +
      reader.flush();

    expect(reader.capturedToken()).toBe(TOKEN);
    expect(emitted).not.toContain(TOKEN);
    expect(emitted).toContain(WORKBENCH_REDACTED_SECRET);
  });

  test("captures a token that ends exactly at the stream's end", () => {
    const reader = createRedactingPtyReader();
    const emitted = reader.push(`token=${TOKEN}`) + reader.flush();

    expect(reader.capturedToken()).toBe(TOKEN);
    expect(emitted).not.toContain(TOKEN);
  });

  test("captures nothing and passes benign output through unchanged", () => {
    const reader = createRedactingPtyReader();
    const benign = "$ ls -la\nREADME.md  package.json\n";
    const emitted = reader.push(benign) + reader.flush();

    expect(reader.capturedToken()).toBeNull();
    expect(emitted).toBe(benign);
  });
});
