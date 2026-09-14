import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** No chat thread with that id exists on this assessment. */
export class AssessmentChatThreadNotFoundError extends AppError {
  constructor(message = "That chat is no longer available") {
    super("ASSESSMENT_CHAT_THREAD_NOT_FOUND", message);
  }
}
