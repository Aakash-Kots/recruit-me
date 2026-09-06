import { IntegrationProvider } from "@/lib/enums/integrations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored integration provider back as the enum. */
export function toIntegrationProvider(value: string): IntegrationProvider {
  return (
    Object.values(IntegrationProvider).find((entry) => entry === value) ??
    IntegrationProvider.CalCom
  );
}
