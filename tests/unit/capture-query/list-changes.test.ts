import { describe, expect, test } from "vitest";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { listChanges } from "@/lib/helpers/capture-query/list-changes";
import type { CaptureChangePage, CaptureView } from "@/lib/types/capture-query";
import {
  codeChange,
  session,
  SESSION_ID,
  toCaptureView,
  turn,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LIMIT = 50;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The agent writing `src/limiter.ts`, the candidate reworking it after, and one untimed change. */
async function toEditedView(): Promise<CaptureView> {
  return toCaptureView({
    sessions: [session({ id: SESSION_ID })],
    turns: [turn({ id: "t1", start: 0, end: 30 })],
    codeChanges: [
      codeChange({
        id: "human-edit",
        proposedAt: null,
        resolvedAt: 50,
        path: "src/limiter.ts",
        origin: CodeChangeOrigin.Human,
      }),
      codeChange({
        id: "untimed",
        proposedAt: null,
        resolvedAt: null,
        path: "src/limiter.ts",
        origin: CodeChangeOrigin.Untracked,
      }),
      codeChange({
        id: "agent-edit",
        proposedAt: 10,
        resolvedAt: 11,
        turnId: "t1",
        path: "src/limiter.ts",
      }),
      codeChange({
        id: "sibling",
        proposedAt: 20,
        resolvedAt: 21,
        turnId: "t1",
        path: "src/limiter-utils.ts",
      }),
      codeChange({
        id: "nested",
        proposedAt: 25,
        resolvedAt: 26,
        turnId: "t1",
        path: "src/limiter/bucket.ts",
      }),
    ],
  });
}

/** The keys of one page's changes, in order. */
function toKeys(page: CaptureChangePage): string[] {
  return page.items.map(({ key }) => key);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listChanges", () => {
  test("lists every change oldest first, an untimed one last", async () => {
    const page = listChanges({
      view: await toEditedView(),
      path: null,
      cursor: null,
      limit: LIMIT,
    });

    expect(toKeys(page)).toEqual([
      "D:agent-edit",
      "D:sibling",
      "D:nested",
      "D:human-edit",
      "D:untimed",
    ]);
    expect(page.totalCount).toBe(5);
    expect(page.nextCursor).toBeNull();
  });

  test("one file's history shows the candidate's edit after the agent's, with turn keys", async () => {
    const page = listChanges({
      view: await toEditedView(),
      path: "src/limiter.ts",
      cursor: null,
      limit: LIMIT,
    });

    expect(
      page.items.map(({ key, origin, turnKey, promptSha256 }) => ({
        key,
        origin,
        turnKey,
        promptSha256,
      })),
    ).toEqual([
      {
        key: "D:agent-edit",
        origin: CodeChangeOrigin.AgentTool,
        turnKey: "E:t1",
        promptSha256: "prompt-t1",
      },
      {
        key: "D:human-edit",
        origin: CodeChangeOrigin.Human,
        turnKey: null,
        promptSha256: null,
      },
      {
        key: "D:untimed",
        origin: CodeChangeOrigin.Untracked,
        turnKey: null,
        promptSha256: null,
      },
    ]);
  });

  test("a directory matches the files under it, not a sibling sharing its prefix", async () => {
    const page = listChanges({
      view: await toEditedView(),
      path: "src/limiter/",
      cursor: null,
      limit: LIMIT,
    });

    expect(toKeys(page)).toEqual(["D:nested"]);
  });

  test("paging returns every change once, the untimed one on the last page", async () => {
    const view = await toEditedView();
    const first = listChanges({ view, path: null, cursor: null, limit: 2 });
    const second = listChanges({
      view,
      path: null,
      cursor: first.nextCursor,
      limit: 2,
    });
    const third = listChanges({
      view,
      path: null,
      cursor: second.nextCursor,
      limit: 2,
    });

    expect([toKeys(first), toKeys(second), toKeys(third)]).toEqual([
      ["D:agent-edit", "D:sibling"],
      ["D:nested", "D:human-edit"],
      ["D:untimed"],
    ]);
    expect(third.nextCursor).toBeNull();
  });
});
