// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Who authored a turn in a chat completion. */
export enum MessageRole {
  System = "system",
  User = "user",
  Assistant = "assistant",
}

/** How much reasoning budget OpenRouter should allocate to a call. */
export enum ReasoningEffort {
  Max = "max",
  XHigh = "xhigh",
  High = "high",
  Medium = "medium",
  Low = "low",
  Minimal = "minimal",
  None = "none",
}

/** Voyage distinguishes indexed documents from search queries when embedding. */
export enum VoyageInputType {
  Document = "document",
  Query = "query",
}
