import { describe, expect, test } from "vitest";
import { readIndexUsageFromPlan } from "@/lib/helpers/eval/read-index-usage-from-plan";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INDEX_NAME = "profile_chunk_embedding_idx";

// Shaped as Postgres actually emits it: an array holding one object with a
// "Plan" root, sub-plans nested under "Plans", and the index named on the
// scanning node rather than on the root.
const INDEX_SCAN_PLAN = [
  {
    Plan: {
      "Node Type": "Limit",
      "Plan Rows": 10,
      Plans: [
        {
          "Node Type": "Nested Loop",
          "Join Type": "Inner",
          Plans: [
            {
              "Node Type": "Index Scan",
              "Scan Direction": "NoMovement",
              "Index Name": INDEX_NAME,
              "Relation Name": "profile_chunk",
              Alias: "profile_chunk",
            },
          ],
        },
      ],
    },
  },
];

const SEQUENTIAL_SCAN_PLAN = [
  {
    Plan: {
      "Node Type": "Limit",
      Plans: [
        {
          "Node Type": "Sort",
          "Sort Key": ["((profile_chunk.embedding <=> $1))"],
          Plans: [
            {
              "Node Type": "Nested Loop",
              Plans: [
                {
                  "Node Type": "Seq Scan",
                  "Relation Name": "profile_chunk",
                  Alias: "profile_chunk",
                },
              ],
            },
          ],
        },
      ],
    },
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readIndexUsageFromPlan", () => {
  test("an index scan on the target index is detected", () => {
    expect(readIndexUsageFromPlan(INDEX_SCAN_PLAN, INDEX_NAME)).toBe(true);
  });

  // This is the case that makes the whole recall check non-vacuous. Postgres
  // will not choose an HNSW scan on a small table, so on today's corpus the
  // "approximate" arm is a sequential scan and recall@10 = 1.000 is an exact
  // scan agreeing with an exact scan.
  test("a sequential scan is not mistaken for an index scan", () => {
    expect(readIndexUsageFromPlan(SEQUENTIAL_SCAN_PLAN, INDEX_NAME)).toBe(false);
  });

  test("a scan on a different index does not count", () => {
    expect(
      readIndexUsageFromPlan(INDEX_SCAN_PLAN, "profile_chunk_candidate_idx"),
    ).toBe(false);
  });

  // node-postgres parses a json column for us, but a driver or a version that
  // hands back text must not silently report the index unused.
  test("a plan handed back as text is parsed", () => {
    expect(
      readIndexUsageFromPlan(JSON.stringify(INDEX_SCAN_PLAN), INDEX_NAME),
    ).toBe(true);
  });

  test("an unparseable plan reports the index unused rather than throwing", () => {
    expect(readIndexUsageFromPlan("not json at all", INDEX_NAME)).toBe(false);
  });

  test("a missing plan reports the index unused", () => {
    expect(readIndexUsageFromPlan(null, INDEX_NAME)).toBe(false);
    expect(readIndexUsageFromPlan(undefined, INDEX_NAME)).toBe(false);
    expect(readIndexUsageFromPlan([], INDEX_NAME)).toBe(false);
  });

  // The walk is structural rather than a fixed path, because EXPLAIN nests
  // sub-plans under several different keys and a bitmap scan buries the index
  // one level deeper than a plain index scan does.
  test("the index is found however deeply it is nested", () => {
    const deep = [{ Plan: { Plans: [{ Plans: [{ "Index Name": INDEX_NAME }] }] } }];
    expect(readIndexUsageFromPlan(deep, INDEX_NAME)).toBe(true);
  });

  test("a bitmap index scan on the target index counts as used", () => {
    const bitmap = [
      {
        Plan: {
          "Node Type": "Bitmap Heap Scan",
          Plans: [
            { "Node Type": "Bitmap Index Scan", "Index Name": INDEX_NAME },
          ],
        },
      },
    ];
    expect(readIndexUsageFromPlan(bitmap, INDEX_NAME)).toBe(true);
  });

  // Guards against matching a relation, alias, or sort key that merely contains
  // the index name as a substring.
  test("the index name must match exactly", () => {
    const similar = [{ Plan: { "Index Name": `${INDEX_NAME}_old` } }];
    expect(readIndexUsageFromPlan(similar, INDEX_NAME)).toBe(false);
  });
});
