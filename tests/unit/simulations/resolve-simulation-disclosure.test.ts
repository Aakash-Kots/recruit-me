import { describe, expect, test } from "vitest";
import {
  SimulationCallRecordingConsentVersion,
  SimulationDisclosureVersion,
} from "@/lib/enums/simulations";
import { resolveSimulationCallRecordingConsent } from "@/lib/helpers/simulations/resolve-simulation-call-recording-consent";
import { resolveSimulationDisclosure } from "@/lib/helpers/simulations/resolve-simulation-disclosure";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveSimulationDisclosure", () => {
  test("resolves an unstamped attempt to V2, which discloses the screen and camera", () => {
    const disclosure = resolveSimulationDisclosure(null);

    expect(disclosure.version).toBe(SimulationDisclosureVersion.V2);
    expect(disclosure.seen.join(" ")).toContain(
      "your entire screen, your camera",
    );
  });

  test("still resolves an attempt stamped under V1", () => {
    expect(
      resolveSimulationDisclosure(SimulationDisclosureVersion.V1).version,
    ).toBe(SimulationDisclosureVersion.V1);
  });

  test("falls back to the current version for an unknown number", () => {
    expect(resolveSimulationDisclosure(99).version).toBe(
      SimulationDisclosureVersion.V2,
    );
  });
});

describe("resolveSimulationCallRecordingConsent", () => {
  test("resolves an unstamped attempt to V2", () => {
    expect(resolveSimulationCallRecordingConsent(null).version).toBe(
      SimulationCallRecordingConsentVersion.V2,
    );
  });

  test("still resolves an attempt stamped under V1", () => {
    expect(
      resolveSimulationCallRecordingConsent(
        SimulationCallRecordingConsentVersion.V1,
      ).version,
    ).toBe(SimulationCallRecordingConsentVersion.V1);
  });
});
