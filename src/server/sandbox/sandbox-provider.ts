import type { SandboxProviderKind, SandboxRuntimeState } from "@/lib/enums/workbench";
import type {
  BuildPortOriginTemplateInput,
  CreateSandboxInput,
  RefreshSandboxTimeoutInput,
  SandboxHandle,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The seam the workbench services are written against, so the E2B SDK never
// reaches a service and a second host can be added without touching them.
/** One cloud sandbox host, as the workbench lifecycle uses it. */
export type SandboxProvider = {
  kind: SandboxProviderKind;
  create: (input: CreateSandboxInput) => Promise<SandboxHandle>;
  resume: (providerSandboxId: string) => Promise<SandboxHandle>;
  pause: (providerSandboxId: string) => Promise<void>;
  /** Push the provider's own auto-pause clock out by another window. */
  refreshTimeout: (input: RefreshSandboxTimeoutInput) => Promise<void>;
  terminate: (providerSandboxId: string) => Promise<void>;
  readRuntimeState: (providerSandboxId: string) => Promise<SandboxRuntimeState>;
  // Pure and synchronous on purpose: resolving a host must never resume a paused
  // sandbox, so it is derived from the id rather than read from a live handle.
  /** The `{port}` origin template the browser substitutes, or null if it drifts from `daemonUrl`. */
  buildPortOriginTemplate: (input: BuildPortOriginTemplateInput) => string | null;
};
