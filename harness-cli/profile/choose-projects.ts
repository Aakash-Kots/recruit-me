import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { askQuestion } from "../runtime/ask-question.ts";
import type { TranscriptScan } from "./scan-transcripts.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The scanned repositories to offer, and the project keys that start ticked. */
export type ChooseRepositoriesInput = {
  scan: TranscriptScan;
  tickedKeys: ReadonlySet<string>;
};

type ChecklistRow = {
  /** Null for a group that is shown but never uploaded. */
  projectKey: string | null;
  label: string;
  detail: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INSTRUCTIONS = [
  "Toggle numbers (for example `1 3 5-7`), then press Enter on an empty line to finish.",
  "Only what you tick is uploaded, and you can exclude it later on the Agentic profile page.",
  "Work repositories may belong to your employer: leave them unticked unless you may share them.",
  "Repositories you leave unticked are never captured from this machine.",
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toChecklistRows(scan: TranscriptScan): ChecklistRow[] {
  const repositories = scan.repositories.map((repository) => ({
    projectKey: repository.project.projectKey,
    label:
      repository.project.gitRemote === null
        ? `${repository.project.displayName} (no remote)`
        : repository.project.projectKey,
    detail: pluralize(repository.sessionCount, "session"),
  }));
  const neverUploaded = [
    { label: "Not a repository", count: scan.notARepositorySessionCount },
    { label: "Assessment (already captured)", count: scan.assessmentSessionCount },
  ].flatMap(({ label, count }) =>
    count === 0
      ? []
      : [{ projectKey: null, label, detail: `${pluralize(count, "session")}  (never uploaded)` }],
  );
  return [...repositories, ...neverUploaded];
}

function renderChecklist(rows: readonly ChecklistRow[], tickedKeys: ReadonlySet<string>): string {
  const labelWidth = rows.reduce((widest, row) => Math.max(widest, row.label.length), 0);
  const numberWidth = String(rows.length).length;
  return rows
    .map((row, index) => {
      if (row.projectKey === null) {
        return `         ${" ".repeat(numberWidth)}  ${row.label.padEnd(labelWidth)}  ${row.detail}`;
      }
      const box = tickedKeys.has(row.projectKey) ? "[x]" : "[ ]";
      const number = String(index + 1).padStart(numberWidth);
      return `  ${box}  ${number}  ${row.label.padEnd(labelWidth)}  ${row.detail}`;
    })
    .join("\n");
}

// Numbers are 1-based as shown; a range like `5-7` names each row in it.
function toRowIndexes(answer: string): number[] {
  return answer.split(/[\s,]+/).flatMap((token) => {
    const range = /^(\d+)(?:-(\d+))?$/.exec(token);
    if (!range) return [];
    const start = Number(range[1]);
    const end = range[2] === undefined ? start : Number(range[2]);
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, offset) => start + offset - 1);
  });
}

// /////////////////////////////////////////////
/* Checklist */
// /////////////////////////////////////////////

/** One line summing up a scan: every session found, how many repositories, and since when. */
export function describeScan(scan: TranscriptScan): string {
  const sessionCount = scan.repositories.reduce(
    (total, repository) => total + repository.sessionCount,
    scan.notARepositorySessionCount + scan.assessmentSessionCount,
  );
  const repositoryCount = scan.repositories.length;
  const repositories = `${repositoryCount} ${repositoryCount === 1 ? "repository" : "repositories"}`;
  const since = scan.firstActivityAt ? ` since ${formatCalendarDate(scan.firstActivityAt)}` : "";
  return `Found ${pluralize(sessionCount, "session")} in ${repositories}${since}.`;
}

// Callers only reach this with a terminal: a script can never tick a repository
// for the candidate.
/** Show the numbered repository checklist and return the project keys ticked when the candidate finishes. */
export async function chooseRepositories({
  scan,
  tickedKeys,
}: ChooseRepositoriesInput): Promise<ReadonlySet<string>> {
  const rows = toChecklistRows(scan);
  console.log(`\n${INSTRUCTIONS}\n`);
  let current = tickedKeys;
  for (;;) {
    console.log(`${renderChecklist(rows, current)}\n`);
    const answer = await askQuestion("Toggle: ");
    if (answer === "") return current;
    const toggledKeys = new Set(
      toRowIndexes(answer).flatMap((index) => {
        const projectKey = rows[index]?.projectKey;
        return projectKey ? [projectKey] : [];
      }),
    );
    current = new Set([
      ...[...current].filter((key) => !toggledKeys.has(key)),
      ...[...toggledKeys].filter((key) => !current.has(key)),
    ]);
  }
}
