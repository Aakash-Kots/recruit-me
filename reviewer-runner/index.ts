import { parseArgs } from "node:util";
import {
  CODE_REVIEW_SLOT_BASE_PORT,
  CODE_REVIEW_SLOT_USERS,
} from "@/lib/constants/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import { runReviewSlot } from "./run-review-slot.ts";

// /////////////////////////////////////////////
/* Runner */
// /////////////////////////////////////////////

const { values } = parseArgs({ options: { slot: { type: "string" } } });
const slotIndex = Number(values.slot);
if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= CODE_REVIEW_SLOT_USERS.length) {
  console.error(`[reviewer-runner] --slot must be 0 to ${CODE_REVIEW_SLOT_USERS.length - 1}`);
  process.exit(2);
}

const outcome = await runReviewSlot({
  paths: buildCodeReviewSlotPaths(slotIndex),
  port: CODE_REVIEW_SLOT_BASE_PORT + slotIndex,
});
console.log(`[reviewer-runner] slot ${slotIndex} finished: ${outcome}`);
// The outcome file is the result; exiting also reaps anything OpenCode left behind.
process.exit(0);
