import { describe, expect, test } from "vitest";
import { toCwdRelativePath } from "@/lib/helpers/harness/to-cwd-relative-path";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCwdRelativePath", () => {
  test("rebases an absolute path inside cwd onto a relative one", () => {
    expect(
      toCwdRelativePath({
        absolutePath: "/home/candidate/repo/src/app.ts",
        cwd: "/home/candidate/repo",
      }),
    ).toBe("src/app.ts");
  });

  test("tolerates a trailing slash on cwd", () => {
    expect(
      toCwdRelativePath({
        absolutePath: "/home/candidate/repo/src/app.ts",
        cwd: "/home/candidate/repo/",
      }),
    ).toBe("src/app.ts");
  });

  test("returns null for an absolute path outside cwd", () => {
    expect(
      toCwdRelativePath({
        absolutePath: "/etc/passwd",
        cwd: "/home/candidate/repo",
      }),
    ).toBeNull();
  });

  test("rejects a sibling directory that shares the cwd prefix", () => {
    expect(
      toCwdRelativePath({
        absolutePath: "/home/candidate/repo-secrets/x",
        cwd: "/home/candidate/repo",
      }),
    ).toBeNull();
  });

  test("keeps a safe already-relative path", () => {
    expect(
      toCwdRelativePath({ absolutePath: "src/app.ts", cwd: "/repo" }),
    ).toBe("src/app.ts");
  });

  test("rejects a relative path that climbs out with ..", () => {
    expect(
      toCwdRelativePath({ absolutePath: "../secrets/x", cwd: "/repo" }),
    ).toBeNull();
  });

  test("returns null for an absolute path when cwd is missing", () => {
    expect(
      toCwdRelativePath({ absolutePath: "/repo/src/app.ts", cwd: undefined }),
    ).toBeNull();
  });

  test("returns null for a null or empty path", () => {
    expect(toCwdRelativePath({ absolutePath: null, cwd: "/repo" })).toBeNull();
    expect(toCwdRelativePath({ absolutePath: "", cwd: "/repo" })).toBeNull();
  });
});
