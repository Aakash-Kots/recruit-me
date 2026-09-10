import { CandidateCallList } from "@/app/dashboard/(shell)/calls/components/candidate-call-list";
import { splitCandidateCalls } from "@/lib/helpers/calls/split-candidate-calls";
import { requireUser } from "@/server/auth";
import { listCandidateCalls } from "@/server/services/calls/list-candidate-calls";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only the allowlisted view crosses into this tree, so what Next serialises
// into the payload is the whole of what a candidate is allowed to know: no
// summary, no stage, no note, nothing about who else is in the running.
/** What businesses have booked with you, and nothing about how it is going. */
export async function CandidateCallsPanel() {
  const user = await requireUser();
  const calls = await listCandidateCalls({ userId: user.id });
  const { upcoming, past } = splitCandidateCalls({ calls, now: new Date() });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Calls</h1>
        <p className="text-muted-foreground text-sm">
          When a business books a call with you, it shows up here with the link
          you need to join it.
        </p>
      </div>

      <CandidateCallList
        title="Coming up"
        emptyMessage="Nothing booked. Businesses that want to talk will schedule here."
        calls={upcoming}
        isJoinable
      />
      <CandidateCallList
        title="Already happened"
        emptyMessage="No calls yet."
        calls={past}
        isJoinable={false}
      />
    </div>
  );
}
