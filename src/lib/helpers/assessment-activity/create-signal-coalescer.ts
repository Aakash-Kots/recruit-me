import type { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import type {
  SignalCoalescer,
  SignalCoalescerInput,
} from "@/lib/types/assessment-activity";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Leading edge so a lone signal lands at once, trailing so a burst's last is never
// dropped; a trailing flush opens a fresh window, capping one flush per window.
/** Merge signals so at most one flush, listing every source seen, goes out per window. */
export function createSignalCoalescer({
  windowMs,
  onFlush,
  setTimer,
  clearTimer,
}: SignalCoalescerInput): SignalCoalescer {
  let timer: unknown = null;
  let pendingSources: ReadonlySet<AssessmentActivitySignalSource> = new Set();

  const openWindow = () => {
    timer = setTimer(() => {
      timer = null;
      if (pendingSources.size === 0) return;
      const sources = [...pendingSources];
      pendingSources = new Set();
      onFlush(sources);
      openWindow();
    }, windowMs);
  };

  return {
    push(source) {
      if (timer === null) {
        onFlush([source]);
        openWindow();
        return;
      }
      pendingSources = new Set([...pendingSources, source]);
    },
    dispose() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      pendingSources = new Set();
    },
  };
}
