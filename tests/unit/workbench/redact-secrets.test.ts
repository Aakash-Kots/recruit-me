import { describe, expect, test } from "vitest";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECRETS = [
  "sk-ant-api03-abcdefghijklmnopqrstuvwx",
  "ghp_abcdefghijklmnopqrstuvwxyz0123",
  "gho_abcdefghijklmnopqrstuvwxyz0123",
  "github_pat_11ABCDEFG0123456789_abcdefghij",
  "AKIAIOSFODNN7EXAMPLE",
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("redactSecrets", () => {
  test.each(SECRETS)("%s is redacted in the middle of a command", (secret) => {
    expect(redactSecrets(`export TOKEN=${secret} && bun run deploy`)).toBe(
      `export TOKEN=${WORKBENCH_REDACTED_SECRET} && bun run deploy`,
    );
  });

  test("a bearer header is redacted along with its token", () => {
    expect(
      redactSecrets(`curl -H "Authorization: Bearer abc.def.ghi" https://x.dev`),
    ).toBe(`curl -H "${WORKBENCH_REDACTED_SECRET}" https://x.dev`);
  });

  test("every occurrence in one string is redacted", () => {
    const secret = SECRETS[1] ?? "";

    expect(redactSecrets(`${secret} ${secret}`)).toBe(
      `${WORKBENCH_REDACTED_SECRET} ${WORKBENCH_REDACTED_SECRET}`,
    );
  });

  test.each([
    "git checkout sk-ant-short",
    "cat ghp_notes.md",
    "echo AKIA_LOWERCASE_not_a_key",
    "grep -r Authorization src/",
    "ask-anthropic-docs --help",
  ])("the look-alike %s is left untouched", (benign) => {
    expect(redactSecrets(benign)).toBe(benign);
  });
});
