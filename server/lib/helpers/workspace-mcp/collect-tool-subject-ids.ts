import { COPILOT_ENTITY_ARG_KEY } from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every entity id a read tool takes, so the access log can answer "who looked at
// this candidate" without replaying the arguments.
const SUBJECT_ID_KEYS = [
  ...Object.values(COPILOT_ENTITY_ARG_KEY),
  "agentSessionId",
];

const SUBJECT_ID_LIST_KEY = "ids";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The workspace record ids one tool call's arguments name. */
export function collectToolSubjectIds(input: Record<string, unknown>): string[] {
  const listed = input[SUBJECT_ID_LIST_KEY];
  return [
    ...SUBJECT_ID_KEYS.map((key) => input[key]),
    ...(Array.isArray(listed) ? listed : []),
  ].filter((value): value is string => typeof value === "string");
}
