import type {
  IncidentRecordingCheckInput,
  ListedIncidentClip,
} from "@/lib/types/eval-incidents";
import { listIncidentClips } from "@/server/services/eval-incidents/list-incident-clips";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns keys only: each observe step recomputes its clip from them.
/** Cut a Steering attempt's incidents into recording clips, marking the ones too little footage covers. */
export async function executeListIncidentClipsActivity(
  input: IncidentRecordingCheckInput,
): Promise<ListedIncidentClip[]> {
  try {
    return await listIncidentClips(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
