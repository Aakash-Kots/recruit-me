import { AgenticCaptureProjectStatus, AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import { announceProject } from "./announce-project.ts";
import { chooseRepositories } from "./choose-projects.ts";
import {
  LocalProjectStatus,
  readLocalProjects,
  setLocalProjectStatus,
  withProfileLock,
  type ProfileConnection,
} from "./profile-state.ts";
import type { TranscriptScan } from "./scan-transcripts.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The connection to announce through and the scan whose repositories are offered. */
export type ChooseProjectsInput = {
  connection: ProfileConnection;
  scan: TranscriptScan;
};

// /////////////////////////////////////////////
/* Choose */
// /////////////////////////////////////////////

// A ticked repository is announced as a backfill, which includes it unless the
// candidate excluded it on the page; an unticked one is declined locally and
// never announced, so not even its name leaves the machine.
/** Show the checklist with the included repositories ticked, then announce the ticked ones and decline the rest. */
export async function chooseProjects({ connection, scan }: ChooseProjectsInput): Promise<void> {
  const projects = await readLocalProjects();
  const tickedKeys = await chooseRepositories({
    scan,
    tickedKeys: new Set(
      scan.repositories
        .map(({ project }) => project.projectKey)
        .filter((key) => projects[key]?.status === LocalProjectStatus.Included),
    ),
  });

  for (const { project } of scan.repositories) {
    if (!tickedKeys.has(project.projectKey)) {
      await withProfileLock(() =>
        setLocalProjectStatus(project.projectKey, LocalProjectStatus.Declined),
      );
      continue;
    }
    const status = await announceProject({
      connection,
      project,
      source: AgenticCaptureSessionSource.Backfill,
    });
    if (status === AgenticCaptureProjectStatus.Excluded) {
      console.log(
        `  ${project.displayName}: excluded on the Agentic profile page; include it there first.`,
      );
    } else if (status === null) {
      console.log(
        `  ${project.displayName}: could not be announced; run \`kismet profile sync --choose\` to retry.`,
      );
    }
  }
}
