import { CalendarBlank, ClockCounterClockwise } from "@phosphor-icons/react/ssr";
import { CandidateCallList } from "@/app/dashboard/(shell)/calls/components/candidate-call-list";
import { splitCandidateCalls } from "@/lib/helpers/calls/split-candidate-calls";
import { requireUser } from "@/server/auth";
import { listCandidateCalls } from "@/server/services/calls/list-candidate-calls";
import { PageHeader } from "@/shared-components/page-header";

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
      <PageHeader
        title="Calls"
        meta="When a business books a call with you, it shows up here with the link you need to join it."
      />

      <CandidateCallList
        title="Coming up"
        emptyIcon={CalendarBlank}
        emptyTitle="Nothing booked"
        emptyDescription="Businesses that want to talk will schedule here."
        calls={upcoming}
        isJoinable
      />
      <CandidateCallList
        title="Already happened"
        emptyIcon={ClockCounterClockwise}
        emptyTitle="No calls yet"
        emptyDescription="Calls you have had with businesses will be listed here."
        calls={past}
        isJoinable={false}
      />
    </div>
  );
}
