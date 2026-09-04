import {
  RESUME_DOCUMENT_DATE_SEPARATOR,
  RESUME_DOCUMENT_PRESENT_LABEL,
} from "@/lib/constants/resume-document";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatResumeDateRangeInput = {
  startedOn: string | null;
  endedOn: string | null;
  isCurrent?: boolean;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Join a start and end into one range, reading a current role as "Present". */
export function formatResumeDateRange(
  input: FormatResumeDateRangeInput,
): string | null {
  const resolvedEnd = input.isCurrent
    ? RESUME_DOCUMENT_PRESENT_LABEL
    : input.endedOn;
  if (input.startedOn && resolvedEnd) {
    return `${input.startedOn}${RESUME_DOCUMENT_DATE_SEPARATOR}${resolvedEnd}`;
  }
  return input.startedOn ?? resolvedEnd;
}
