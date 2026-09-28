import { describe, expect, test } from "vitest";
import {
  DiffFileStatus,
  WorkbenchFileTreeNodeKind,
} from "@/lib/enums/workbench";
import { buildWorkbenchFileTree } from "@/lib/helpers/workbench/build-workbench-file-tree";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkbenchFileTree", () => {
  test("lists folders before files, each alphabetically", () => {
    const tree = buildWorkbenchFileTree({
      paths: ["zeta.ts", "src/b.ts", "alpha.md", "lib/c.ts", "src/a.ts"],
      statusByPath: new Map(),
    });

    expect(tree.map((node) => node.name)).toEqual([
      "lib",
      "src",
      "alpha.md",
      "zeta.ts",
    ]);
    const src = tree[1];
    expect(src?.kind).toBe(WorkbenchFileTreeNodeKind.Directory);
    if (src?.kind !== WorkbenchFileTreeNodeKind.Directory) return;
    expect(src.path).toBe("src");
    expect(src.children.map((node) => node.path)).toEqual([
      "src/a.ts",
      "src/b.ts",
    ]);
  });

  test("nests deep paths and gives each folder its full path", () => {
    const [app] = buildWorkbenchFileTree({
      paths: ["app/api/users/route.ts"],
      statusByPath: new Map(),
    });

    expect(app?.kind).toBe(WorkbenchFileTreeNodeKind.Directory);
    if (app?.kind !== WorkbenchFileTreeNodeKind.Directory) return;
    const [api] = app.children;
    if (api?.kind !== WorkbenchFileTreeNodeKind.Directory) return;
    const [users] = api.children;
    expect(users?.path).toBe("app/api/users");
  });

  test("marks changed files and every folder above them", () => {
    const tree = buildWorkbenchFileTree({
      paths: ["src/api/route.ts", "src/other.ts", "docs/readme.md"],
      statusByPath: new Map([["src/api/route.ts", DiffFileStatus.Modified]]),
    });

    const [docs, src] = tree;
    expect(docs?.kind === WorkbenchFileTreeNodeKind.Directory && docs.hasChanges).toBe(false);
    expect(src?.kind === WorkbenchFileTreeNodeKind.Directory && src.hasChanges).toBe(true);
    if (src?.kind !== WorkbenchFileTreeNodeKind.Directory) return;
    const [api, other] = src.children;
    expect(api?.kind === WorkbenchFileTreeNodeKind.Directory && api.hasChanges).toBe(true);
    expect(other).toEqual({
      kind: WorkbenchFileTreeNodeKind.File,
      name: "other.ts",
      path: "src/other.ts",
      status: null,
    });
  });
});
