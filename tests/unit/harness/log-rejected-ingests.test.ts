import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { logRejectedIngests } from "../../../server/lib/helpers/harness/log-rejected-ingests";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROMPT = "my secret prompt";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("logRejectedIngests", () => {
  const consoleErrorSpy = vi.spyOn(console, "error");

  beforeEach(() => {
    consoleErrorSpy.mockReset().mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockReset();
  });

  test("logs a failed write by name and database code, never its message", () => {
    const failure = new Error(`Failed query: insert params: ${PROMPT}`, {
      cause: Object.assign(new Error("duplicate"), { code: "23505" }),
    });

    logRejectedIngests([
      { status: "fulfilled", value: 1 },
      { status: "rejected", reason: failure },
    ]);

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith("[harness] ingest failed", {
      name: "Error",
      code: "23505",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain(PROMPT);
  });

  test("logs nothing when every write landed", () => {
    logRejectedIngests([{ status: "fulfilled", value: 1 }]);

    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
