import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The assessment is not in progress or is not a workbench assessment. */
export class WorkbenchNotOpenableError extends AppError {
  constructor(message = "This assessment has no workbench to open") {
    super("WORKBENCH_NOT_OPENABLE", message);
  }
}

/** The sandbox provider failed to create, start, or reach a sandbox. */
export class SandboxProvisionError extends AppError {
  constructor(message = "The workbench could not be started") {
    super("SANDBOX_PROVISION_FAILED", message);
  }
}

/** The provider no longer knows the sandbox id; the row must be recreated. */
export class SandboxGoneError extends AppError {
  constructor(message = "The sandbox no longer exists at the provider") {
    super("SANDBOX_GONE", message);
  }
}

/** An E2B_* or WORKBENCH_* variable is missing or not the shape the provider needs. */
export class SandboxConfigurationError extends AppError {
  constructor(message = "The sandbox provider is not configured correctly") {
    super("SANDBOX_MISCONFIGURED", message);
  }
}
