import { tz } from "@date-fns/tz";
import {
  differenceInCalendarDays,
  format,
  isSameDay,
  isSameYear,
} from "date-fns";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCopilotDaySeparatorLabelsInput = {
  /** Each turn's prompt instant, ISO, in thread order. */
  sentAts: string[];
  now: Date;
  /** The reader's IANA zone, whose calendar decides where a day turns over. */
  timeZone: string;
};

type ToDayLabelInput = {
  sentAt: Date;
  now: Date;
  timeZone: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Past a week a weekday is ambiguous, so the label falls back to a date.
const WEEKDAY_LABEL_MAX_DAYS_AGO = 6;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A day's name relative to today: Today, Yesterday, a weekday, then a date. */
function toDayLabel({ sentAt, now, timeZone }: ToDayLabelInput): string {
  const inZone = { in: tz(timeZone) };
  const daysAgo = differenceInCalendarDays(now, sentAt, inZone);
  if (daysAgo <= 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo <= WEEKDAY_LABEL_MAX_DAYS_AGO) {
    return format(sentAt, "EEEE", inZone);
  }
  return format(
    sentAt,
    isSameYear(sentAt, now, inZone) ? "MMM d" : "MMM d, yyyy",
    inZone,
  );
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// A thread that is all from today shows no separator, so the first turn gets
// one only when it was sent on an earlier day.
/** The day label above each turn, or null when the turn continues the day before it. */
export function toCopilotDaySeparatorLabels({
  sentAts,
  now,
  timeZone,
}: ToCopilotDaySeparatorLabelsInput): (string | null)[] {
  const inZone = { in: tz(timeZone) };
  return sentAts.map((iso, index) => {
    const sentAt = new Date(iso);
    const previous = sentAts[index - 1];
    const startsDay =
      previous === undefined
        ? differenceInCalendarDays(now, sentAt, inZone) > 0
        : !isSameDay(new Date(previous), sentAt, inZone);
    return startsDay ? toDayLabel({ sentAt, now, timeZone }) : null;
  });
}
