import { WorkbenchFileTreeNodeKind } from "@/lib/enums/workbench";
import type {
  BuildWorkbenchFileTreeInput,
  WorkbenchFileTreeNode,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A path split into what is left of it below the level being built. */
type RemainingPath = {
  path: string;
  segments: readonly string[];
};

type BuildTreeLevelInput = {
  entries: readonly RemainingPath[];
  parentPath: string;
  statusByPath: BuildWorkbenchFileTreeInput["statusByPath"];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function compareNodeNames(
  left: WorkbenchFileTreeNode,
  right: WorkbenchFileTreeNode,
): number {
  return left.name.localeCompare(right.name);
}

function buildTreeLevel({
  entries,
  parentPath,
  statusByPath,
}: BuildTreeLevelInput): readonly WorkbenchFileTreeNode[] {
  const byFirstSegment = Map.groupBy(
    entries.filter((entry) => entry.segments.length > 1),
    (entry) => entry.segments[0] ?? "",
  );

  const directories = [...byFirstSegment].map(
    ([name, nested]): WorkbenchFileTreeNode => {
      const path = parentPath === "" ? name : `${parentPath}/${name}`;
      const children = buildTreeLevel({
        entries: nested.map((entry) => ({
          path: entry.path,
          segments: entry.segments.slice(1),
        })),
        parentPath: path,
        statusByPath,
      });
      return {
        kind: WorkbenchFileTreeNodeKind.Directory,
        name,
        path,
        children,
        hasChanges: children.some((child) =>
          child.kind === WorkbenchFileTreeNodeKind.Directory
            ? child.hasChanges
            : child.status !== null,
        ),
      };
    },
  );

  const files = entries
    .filter((entry) => entry.segments.length === 1)
    .map(
      (entry): WorkbenchFileTreeNode => ({
        kind: WorkbenchFileTreeNodeKind.File,
        name: entry.segments[0] ?? entry.path,
        path: entry.path,
        status: statusByPath.get(entry.path) ?? null,
      }),
    );

  return [
    ...directories.toSorted(compareNodeNames),
    ...files.toSorted(compareNodeNames),
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Folders before files at every level, each alphabetical, as editors list them.
/** Fold a worktree's flat path list into the explorer's nested, sorted tree. */
export function buildWorkbenchFileTree({
  paths,
  statusByPath,
}: BuildWorkbenchFileTreeInput): readonly WorkbenchFileTreeNode[] {
  return buildTreeLevel({
    entries: paths.map((path) => ({ path, segments: path.split("/") })),
    parentPath: "",
    statusByPath,
  });
}
