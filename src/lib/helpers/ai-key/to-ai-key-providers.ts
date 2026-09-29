import { AiKeyProvider } from "@/lib/enums/ai-keys";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored provider back as the enum, or null when unrecognised. */
export function toAiKeyProvider(value: string): AiKeyProvider | null {
  return Object.values(AiKeyProvider).find((entry) => entry === value) ?? null;
}

/** Read a stored provider array back as enums in catalog order, deduped. */
export function toAiKeyProviders(values: readonly string[]): AiKeyProvider[] {
  return Object.values(AiKeyProvider).filter((entry) => values.includes(entry));
}
