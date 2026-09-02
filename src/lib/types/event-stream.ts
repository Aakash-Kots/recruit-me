import type { EventStreamClientEventKind } from "@/lib/enums/event-stream";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One decoded `event:`/`data:` pair, before its payload is validated. */
export type EventStreamFrame = {
  event: string;
  data: string;
};

/** The frames a parser run completed, plus the tail that is still arriving. */
export type EventStreamParse = {
  frames: EventStreamFrame[];
  /** Fed back in with the next chunk; a frame can straddle any chunk boundary. */
  remainder: string;
};

// Generic over the event name so callers pass an enum member rather than a
// string, which is what keeps domain event names out of magic-string territory.
/** One typed message a stream generator yields. */
export type EventStreamMessage<TEvent extends string, TData> = {
  event: TEvent;
  data: TData;
};

/** One frame as a subscriber sees it: a payload, a failure, or the end. */
export type EventStreamClientEvent<TData> =
  | {
      kind: EventStreamClientEventKind.Message;
      event: string;
      data: TData;
    }
  | {
      kind: EventStreamClientEventKind.Failed;
      message: string;
    }
  | {
      kind: EventStreamClientEventKind.Completed;
    };
