import { LinkBreak } from "@phosphor-icons/react/ssr";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { EmptyState } from "@/shared-components/empty-state";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** An OAuth connection page reached without a live request behind it. */
export function OAuthClosedState() {
  return (
    <EntryFrame>
      <div className="w-full">
        <EmptyState
          icon={LinkBreak}
          title="This connection request has ended"
          description="It may have expired or already been answered. Start the connection again from the app you were connecting."
          placement={EmptyStatePlacement.Standalone}
        />
      </div>
    </EntryFrame>
  );
}
