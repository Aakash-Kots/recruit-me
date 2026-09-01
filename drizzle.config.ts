import { defineConfig } from "drizzle-kit";

// Migrations (DDL) must run over the Supabase direct/session connection on
// port 5432, never the transaction pooler on 6543 which cannot run DDL safely.
const databaseUrl = process.env.DATABASE_URL!;

// The port is what distinguishes the modes; the session pooler shares the
// transaction pooler's hostname but runs DDL safely on 5432.
function isTransactionPoolerUrl(connectionString: string): boolean {
  try {
    return new URL(connectionString).port === "6543";
  } catch {
    return false;
  }
}

if (databaseUrl && isTransactionPoolerUrl(databaseUrl)) {
  throw new Error(
    "DATABASE_URL must be the Supabase direct or session connection (port 5432) for Drizzle migrations; the transaction pooler (6543) cannot run DDL safely.",
  );
}

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./src/server/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
});
