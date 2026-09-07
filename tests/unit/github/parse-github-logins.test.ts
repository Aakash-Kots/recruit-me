import { describe, expect, test } from "vitest";
import { parseGithubLogins } from "@/lib/helpers/github/parse-github-logins";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseGithubLogins", () => {
  test("accepts every shape a login is plausibly pasted as", () => {
    const parsed = parseGithubLogins(
      [
        "octocat",
        "@torvalds",
        "https://github.com/gaearon",
        "github.com/sindresorhus/",
        "https://www.github.com/yyx990803?tab=repositories",
        "http://github.com/BurntSushi#readme",
      ].join("\n"),
    );

    expect(parsed.logins).toEqual([
      "octocat",
      "torvalds",
      "gaearon",
      "sindresorhus",
      "yyx990803",
      "BurntSushi",
    ]);
    expect(parsed.unrecognized).toEqual([]);
  });

  test("splits on commas, semicolons and tabs", () => {
    const parsed = parseGithubLogins("octocat, torvalds;gaearon\tdtolnay");

    expect(parsed.logins).toEqual([
      "octocat",
      "torvalds",
      "gaearon",
      "dtolnay",
    ]);
  });

  // The reason spaces are not separators: "picks" is a valid login shape, so a
  // pasted heading would otherwise import a stranger nobody asked for.
  test("never splits on spaces, so a pasted phrase fails as one token", () => {
    const parsed = parseGithubLogins("sarah's picks");

    expect(parsed.logins).toEqual([]);
    expect(parsed.unrecognized).toEqual(["sarah's picks"]);
  });

  test("rejects reserved GitHub paths rather than importing them", () => {
    const parsed = parseGithubLogins(
      "https://github.com/orgs/rust-lang\nhttps://github.com/settings",
    );

    expect(parsed.logins).toEqual([]);
    expect(parsed.unrecognized).toEqual([
      "https://github.com/orgs/rust-lang",
      "https://github.com/settings",
    ]);
  });

  test("rejects logins that break GitHub's own shape rules", () => {
    const parsed = parseGithubLogins(
      ["-leading-hyphen", "trailing-hyphen-", "double--hyphen", "a".repeat(40)].join("\n"),
    );

    expect(parsed.logins).toEqual([]);
    expect(parsed.unrecognized).toHaveLength(4);
  });

  test("accepts a login at exactly the 39-character limit", () => {
    const parsed = parseGithubLogins("a".repeat(39));

    expect(parsed.logins).toEqual(["a".repeat(39)]);
  });

  test("collapses duplicates case-insensitively, keeping the first casing", () => {
    const parsed = parseGithubLogins("octocat\nOCTOCAT\nOctoCat");

    expect(parsed.logins).toEqual(["octocat"]);
    expect(parsed.duplicateCount).toBe(2);
  });

  test("counts a comment line without recording it as unrecognized", () => {
    const parsed = parseGithubLogins("# corpus sweep\n  # indented\noctocat");

    expect(parsed.logins).toEqual(["octocat"]);
    expect(parsed.unrecognized).toEqual([]);
    expect(parsed.commentCount).toBe(2);
  });

  test("dedupes unrecognized tokens, which the batch's unique index requires", () => {
    const parsed = parseGithubLogins("not a login\nnot a login");

    expect(parsed.unrecognized).toEqual(["not a login"]);
    expect(parsed.duplicateCount).toBe(1);
  });

  test("truncates an unrecognized token so it cannot fill the login column", () => {
    const parsed = parseGithubLogins(`${"x ".repeat(200)}`);

    expect(parsed.unrecognized[0]).toHaveLength(120);
  });

  test("reads the mockup's example paste as 8 recognised and 3 unrecognised", () => {
    const parsed = parseGithubLogins(
      [
        "# corpus sweep — org-heavy accounts",
        "octocat",
        "@torvalds",
        "https://github.com/gaearon",
        "github.com/sindresorhus/",
        "kentcdodds, https://github.com/yyx990803?tab=repositories",
        "BurntSushi",
        "dtolnay",
        "https://github.com/orgs/rust-lang",
        "OCTOCAT",
        "-not-a-login-",
        "sarah's picks",
      ].join("\n"),
    );

    expect(parsed.logins).toHaveLength(8);
    expect(parsed.unrecognized).toHaveLength(3);
    expect(parsed.duplicateCount).toBe(1);
    expect(parsed.commentCount).toBe(1);
  });

  test("returns empty results for an empty paste", () => {
    expect(parseGithubLogins("   \n\n  ")).toEqual({
      logins: [],
      unrecognized: [],
      duplicateCount: 0,
      commentCount: 0,
    });
  });
});
