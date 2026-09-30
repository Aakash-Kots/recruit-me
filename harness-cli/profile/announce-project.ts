import { AgenticCaptureProjectStatus, AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import { readRecord, readString } from "@/lib/helpers/common/read-unknown-field";
import type { AgenticProjectAnnouncement } from "@/lib/schemas";
import { AgenticApiMethod, callAgenticApi } from "../runtime/agentic-api.ts";
import {
  setLocalProjectStatus,
  toLocalProjectStatus,
  updateProfileStatus,
  withProfileLock,
  type ProfileConnection,
} from "./profile-state.ts";
import type { RepositoryProject } from "./resolve-project.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One project to announce, and whether the candidate ticked it or a session merely met it. */
export type AnnounceProjectInput = {
  connection: ProfileConnection;
  project: RepositoryProject;
  source: AgenticCaptureSessionSource;
  /** Epoch ms the announcement must settle by; a hook sets it. */
  deadlineMs?: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_OK = 200;
const STATUS_UNAUTHORIZED = 401;

// /////////////////////////////////////////////
/* Announce */
// /////////////////////////////////////////////

// Only the key, name and credential-free remote are sent; the answer is stored
// as the project's local status.
/** Announce a project and record the status the server holds, or null when it could not answer. */
export async function announceProject({
  connection,
  project,
  source,
  deadlineMs,
}: AnnounceProjectInput): Promise<AgenticCaptureProjectStatus | null> {
  const announcement: AgenticProjectAnnouncement = {
    projectKey: project.projectKey,
    displayName: project.displayName,
    gitRemote: project.gitRemote,
    source,
  };
  const response = await callAgenticApi({
    apiOrigin: connection.apiOrigin,
    deviceToken: connection.deviceToken,
    method: AgenticApiMethod.Post,
    path: "/projects",
    body: announcement,
    deadlineMs,
  }).catch(() => null);

  if (response?.status === STATUS_UNAUTHORIZED) {
    await withProfileLock(() => updateProfileStatus({ revoked: true, lastServerStatus: STATUS_UNAUTHORIZED }));
    return null;
  }
  const answered = readString(readRecord(response?.body, "data"), "status");
  const serverStatus = Object.values(AgenticCaptureProjectStatus).find(
    (status) => status === answered,
  );
  if (response?.status !== STATUS_OK || serverStatus === undefined) return null;
  await withProfileLock(() =>
    setLocalProjectStatus(project.projectKey, toLocalProjectStatus(serverStatus)),
  );
  return serverStatus;
}
