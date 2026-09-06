import { describe, expect, test } from "vitest";
import { toGrantedPermissions } from "@/lib/helpers/github-app/to-granted-permissions";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// jsonb().$type<T>() asserts without checking, so this is the only thing standing
// between what GitHub sends and what the column claims to hold.
describe("toGrantedPermissions", () => {
  test("a permission map GitHub sent is kept whole", () => {
    expect(
      toGrantedPermissions({ contents: "write", metadata: "read" }),
    ).toEqual({ contents: "write", metadata: "read" });
  });

  test("a permission name this app has never seen is still kept", () => {
    expect(toGrantedPermissions({ some_future_scope: "admin" })).toEqual({
      some_future_scope: "admin",
    });
  });

  test("entries that are not strings are dropped rather than stored", () => {
    expect(
      toGrantedPermissions({ contents: "write", nested: { level: "read" } }),
    ).toEqual({ contents: "write" });
  });

  test("anything that is not an object becomes an empty map", () => {
    expect(toGrantedPermissions(undefined)).toEqual({});
    expect(toGrantedPermissions(null)).toEqual({});
    expect(toGrantedPermissions("contents:write")).toEqual({});
  });
});
