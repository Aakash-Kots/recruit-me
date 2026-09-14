import { describe, expect, test } from "vitest";
import { removeSearchParam } from "@/lib/helpers/common/remove-search-param";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("removeSearchParam", () => {
  test("returns the bare pathname when the key was the only param", () => {
    expect(
      removeSearchParam({
        pathname: "/org/northwind/settings",
        search: "?github=connected",
        key: "github",
      }),
    ).toBe("/org/northwind/settings");
  });

  test("keeps the other params", () => {
    expect(
      removeSearchParam({
        pathname: "/org/northwind/settings",
        search: "tab=links&github=failed&view=list",
        key: "github",
      }),
    ).toBe("/org/northwind/settings?tab=links&view=list");
  });

  test("leaves the query unchanged when the key is absent", () => {
    expect(
      removeSearchParam({
        pathname: "/org/northwind/settings",
        search: "?tab=links",
        key: "github",
      }),
    ).toBe("/org/northwind/settings?tab=links");
  });

  test("drops every occurrence of a repeated key", () => {
    expect(
      removeSearchParam({
        pathname: "/org/northwind/settings",
        search: "?github=failed&github=connected",
        key: "github",
      }),
    ).toBe("/org/northwind/settings");
  });

  test("returns the bare pathname for an empty query", () => {
    expect(
      removeSearchParam({
        pathname: "/org/northwind/settings",
        search: "",
        key: "github",
      }),
    ).toBe("/org/northwind/settings");
  });
});
