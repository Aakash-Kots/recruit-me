import { describe, expect, test } from "bun:test";
import { readSessionStats } from "../read-session-stats.ts";
import { assistantFixture, readPart, stepStartPart } from "./session-fixtures.ts";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readSessionStats", () => {
  test("counts step starts and lists opened repo files once each", () => {
    const messages = [
      assistantFixture({ parts: [stepStartPart(), readPart("/review/0/repo/src/app.ts")] }),
      assistantFixture({ parts: [stepStartPart(), readPart("src/app.ts"), readPart("README.md")] }),
    ];
    expect(readSessionStats({ messages, repo: "/review/0/repo" })).toEqual({
      steps: 2,
      openedPaths: ["README.md", "src/app.ts"],
    });
  });

  test("drops reads outside the repo", () => {
    const messages = [
      assistantFixture({ parts: [readPart("/etc/passwd"), readPart("../other/secret.ts")] }),
    ];
    expect(readSessionStats({ messages, repo: "/review/0/repo" }).openedPaths).toEqual([]);
  });
});
