import { listObservationWindows } from "@/server/services/capture-annotations/list-observation-windows";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListObservationWindowsActivityInput = {
  sessionRecordId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Keys only: each observe step rebuilds its own window, so step history holds no clips.
/** The keys of the windows a session record's screen recording is observed in, in time order. */
export async function executeListObservationWindowsActivity(
  input: ListObservationWindowsActivityInput,
): Promise<string[]> {
  try {
    const windows = await listObservationWindows(input);
    return windows.map(({ key }) => key);
  } catch (error) {
    throw toInngestError(error);
  }
}
