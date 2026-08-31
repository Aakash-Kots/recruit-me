// Re-export the Inngest client for app-side event sending (server actions,
// Next route handlers). The client itself lives with the workers.
export { inngest } from "../../workers/workflows/inngest-client";
