import { describe, expect, test } from "vitest";
import { accumulateToolCallDeltas } from "@/lib/helpers/ai/accumulate-tool-call-deltas";
import type { ToolCallDeltaFragment } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function fragment(
  index: number,
  parts: {
    id?: string;
    name?: string;
    args?: string;
  },
): ToolCallDeltaFragment {
  return {
    index,
    ...(parts.id === undefined ? {} : { id: parts.id }),
    function: {
      ...(parts.name === undefined ? {} : { name: parts.name }),
      ...(parts.args === undefined ? {} : { arguments: parts.args }),
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("accumulateToolCallDeltas", () => {
  test("returns the current calls unchanged when a chunk carries no fragments", () => {
    const current = [{ id: "call_1", name: "list_commits", arguments: "{}" }];
    expect(accumulateToolCallDeltas(current, undefined)).toEqual(current);
  });

  test("assembles interleaved fragments for two calls into two complete calls", () => {
    let calls = accumulateToolCallDeltas(
      [],
      [
        fragment(0, { id: "call_a", name: "list_commits", args: '{"cur' }),
        fragment(1, { id: "call_b", name: "search_activity", args: '{"que' }),
      ],
    );
    calls = accumulateToolCallDeltas(calls, [
      fragment(0, { args: 'sor":null}' }),
      fragment(1, { args: 'ry":"x"}' }),
    ]);

    expect(calls).toEqual([
      { id: "call_a", name: "list_commits", arguments: '{"cursor":null}' },
      { id: "call_b", name: "search_activity", arguments: '{"query":"x"}' },
    ]);
  });

  test("opens a new call when a fragment arrives with a new index", () => {
    const first = accumulateToolCallDeltas(
      [],
      [fragment(0, { id: "call_a", name: "list_commits", args: "{}" })],
    );
    const second = accumulateToolCallDeltas(first, [
      fragment(1, { id: "call_b", name: "get_pull_requests", args: "{}" }),
    ]);

    expect(second).toHaveLength(2);
    expect(second[1]).toEqual({
      id: "call_b",
      name: "get_pull_requests",
      arguments: "{}",
    });
  });

  test("concatenates argument fragments in arrival order", () => {
    const calls = ['{"a"', ":1,", '"b":2}'].reduce<
      ReturnType<typeof accumulateToolCallDeltas>
    >(
      (accumulated, part, position) =>
        accumulateToolCallDeltas(accumulated, [
          fragment(0, {
            ...(position === 0 ? { id: "call_a", name: "t" } : {}),
            args: part,
          }),
        ]),
      [],
    );

    expect(calls[0]?.arguments).toBe('{"a":1,"b":2}');
  });
});
