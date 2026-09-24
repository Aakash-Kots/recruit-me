import { Check } from "@phosphor-icons/react/ssr";
import { SearchStatusLine } from "@/app/org/[orgSlug]/candidates/(index)/search/components/search-status-line";
import { SEARCH_STAGE_LABELS } from "@/lib/constants/search-terminal";
import { SearchStage } from "@/lib/enums/search-terminal";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchRunLineProps =
  | { isStreaming: true; activeStage: SearchStage | null }
  | { isStreaming: false; resultCount: number };

type SearchStageStepsProps = {
  activeStage: SearchStage | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEARCH_STAGE_ORDER = Object.values(SearchStage);

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Positions only: the stream carries stage boundaries, not counts or timings.
function SearchStageSteps({ activeStage }: SearchStageStepsProps) {
  const activeIndex =
    activeStage === null ? -1 : SEARCH_STAGE_ORDER.indexOf(activeStage);

  return (
    <ol role="list" aria-hidden className="flex list-none items-center gap-1.5">
      {SEARCH_STAGE_ORDER.map((stage, index) => (
        <li key={stage} className="flex items-center gap-1.5">
          {index > 0 ? <span className="bg-border h-px w-4" /> : null}
          <span
            className={cn(
              "flex items-center gap-1 text-xs",
              index <= activeIndex ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {index < activeIndex ? (
              <Check className="text-status-green size-3" />
            ) : (
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  index === activeIndex
                    ? "bg-status-green motion-safe:animate-pulse"
                    : "bg-muted-foreground/40",
                )}
              />
            )}
            <b className={cn(index === activeIndex ? "font-semibold" : "font-normal")}>
              {SEARCH_STAGE_LABELS[stage]}
            </b>
          </span>
        </li>
      ))}
    </ol>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The run's progress while it streams, or its result count once it settles. */
export function SearchRunLine(props: SearchRunLineProps) {
  if (!props.isStreaming) {
    return (
      <p className="text-muted-foreground border-border border-b pb-2 text-sm">
        {props.resultCount} {props.resultCount === 1 ? "result" : "results"} ·
        only candidates who opted into search
      </p>
    );
  }

  return (
    <div className="border-border flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-2 text-sm">
      <SearchStageSteps activeStage={props.activeStage} />
      <SearchStatusLine activeStage={props.activeStage} />
    </div>
  );
}
