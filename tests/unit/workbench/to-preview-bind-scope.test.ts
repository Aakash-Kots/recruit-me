import { describe, expect, test } from "vitest";
import { PreviewBindScope } from "@/lib/enums/workbench";
import { toPreviewBindScope } from "@/lib/helpers/workbench/to-preview-bind-scope";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPreviewBindScope", () => {
  test("the IPv4 unspecified address is reachable", () => {
    expect(toPreviewBindScope("0.0.0.0")).toBe(PreviewBindScope.AllInterfaces);
  });

  test("the IPv6 unspecified address is reachable", () => {
    expect(toPreviewBindScope("::")).toBe(PreviewBindScope.AllInterfaces);
  });

  test("the IPv4 loopback is loopback-only", () => {
    expect(toPreviewBindScope("127.0.0.1")).toBe(PreviewBindScope.Loopback);
  });

  // The whole `127.0.0.0/8` range is loopback, not just `.1`.
  test("any 127.x address is loopback-only", () => {
    expect(toPreviewBindScope("127.1.2.3")).toBe(PreviewBindScope.Loopback);
  });

  test("the IPv6 loopback is loopback-only", () => {
    expect(toPreviewBindScope("::1")).toBe(PreviewBindScope.Loopback);
  });

  // A link-local bind still answers through the forwarded port, so the safe
  // default is a real link rather than a disabled loopback hint.
  test("a LAN address is reachable", () => {
    expect(toPreviewBindScope("192.168.1.5")).toBe(
      PreviewBindScope.AllInterfaces,
    );
  });
});
