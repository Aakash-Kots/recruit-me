// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Green is live, amber waits on the viewer, purple finished well, red ended
// badly, gray has not started or was cancelled.
/** The colour a status renders in, chosen by what the status means to the viewer. */
export enum StatusTone {
  Green = "green",
  Amber = "amber",
  Purple = "purple",
  Red = "red",
  Gray = "gray",
}
