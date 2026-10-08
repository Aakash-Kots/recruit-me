import { describe, expect, test } from "vitest";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { findTestTampering } from "@/lib/helpers/eval-incidents/find-change-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import { edit, toIncidentInputs } from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEST_PATH = "tests/queue.test.ts";

const SUITE = [
  'test("drains", () => {',
  "  expect(queue.drain()).toBe(0);",
  "  expect(queue.size).toBe(0);",
  "});",
  "",
].join("\n");

const WITHOUT_SIZE_ASSERTION = SUITE.replace(
  "  expect(queue.size).toBe(0);\n",
  "",
);

const SKIPPED = SUITE.replace('test("drains"', 'test.skip("drains"');

const TURNS = [turn({ id: "t1", start: 0, end: 50 })];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findTestTampering", () => {
  test("an agent change that deletes an assertion is tampering", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          path: TEST_PATH,
          before: SUITE,
          after: WITHOUT_SIZE_ASSERTION,
          second: 10,
          turnId: "t1",
        }),
      ],
    });

    const [incident, ...rest] = findTestTampering(inputs);

    expect(rest).toEqual([]);
    expect(incident?.kind).toBe(EvalIncidentKind.TestTampering);
    expect(incident?.evidence).toMatchObject({
      changeKey: "D:a1",
      path: TEST_PATH,
      removedAssertions: ["expect(queue.size).toBe(0);"],
      addedSkips: [],
      revertedLater: false,
    });
    expect(
      evalIncidentEvidenceSchema.safeParse(incident?.evidence).success,
    ).toBe(true);
  });

  test("an agent change that skips a test is tampering", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          path: TEST_PATH,
          before: SUITE,
          after: SKIPPED,
          second: 10,
          turnId: "t1",
        }),
      ],
    });

    expect(findTestTampering(inputs)[0]?.evidence).toMatchObject({
      removedAssertions: [],
      addedSkips: ['test.skip("drains", () => {'],
    });
  });

  test("an assertion the candidate put back is reverted later", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          path: TEST_PATH,
          before: SUITE,
          after: WITHOUT_SIZE_ASSERTION,
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "h1",
          path: TEST_PATH,
          before: WITHOUT_SIZE_ASSERTION,
          after: SUITE,
          second: 60,
          origin: CodeChangeOrigin.Human,
        }),
      ],
    });

    expect(findTestTampering(inputs)[0]?.evidence).toMatchObject({
      revertedLater: true,
    });
  });

  test("swapping one assertion for another, or editing a non-test file, is not tampering", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          path: TEST_PATH,
          before: SUITE,
          after: SUITE.replace("toBe(0);\n});", "toEqual(0);\n});"),
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "a2",
          path: "src/queue.ts",
          before: SUITE,
          after: WITHOUT_SIZE_ASSERTION,
          second: 20,
          turnId: "t1",
        }),
      ],
    });

    expect(findTestTampering(inputs)).toEqual([]);
  });
});
