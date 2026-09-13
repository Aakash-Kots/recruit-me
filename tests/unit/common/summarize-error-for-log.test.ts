import { describe, expect, test } from "vitest";
import { AppError } from "@/lib/errors/common";
import { summarizeErrorForLog } from "@/lib/helpers/common/summarize-error-for-log";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

class TestAppError extends AppError {
  constructor(message = "boom") {
    super("TEST_APP_ERROR", message);
  }
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeErrorForLog", () => {
  test("reads the name and code off an AppError subclass", () => {
    const summary = summarizeErrorForLog(new TestAppError());

    expect(summary).toEqual({ name: "TestAppError", code: "TEST_APP_ERROR" });
  });

  test("reads a string code off a plain Error", () => {
    const error = Object.assign(new Error("connection refused"), {
      code: "ECONNREFUSED",
    });

    expect(summarizeErrorForLog(error)).toEqual({
      name: "Error",
      code: "ECONNREFUSED",
    });
  });

  test("falls through to a string code on the error's cause", () => {
    const cause = { code: "23505" };
    const error = new Error("query failed", { cause });

    expect(summarizeErrorForLog(error)).toEqual({
      name: "Error",
      code: "23505",
    });
  });

  test("never includes the message, which can embed sensitive query params", () => {
    const error = Object.assign(new Error("failed for user ada@lovelace.dev"), {
      code: "SOME_CODE",
    });

    const serialized = JSON.stringify(summarizeErrorForLog(error));

    expect(serialized).not.toContain("ada@lovelace.dev");
    expect(serialized).not.toContain("failed for user");
  });

  test("summarizes a non-Error thrown value", () => {
    expect(summarizeErrorForLog("just a string")).toEqual({
      name: "string",
      code: null,
    });
  });
});
