import { defineConfig } from "drizzle-kit";

// Migrations (DDL) must run over the Supabase direct/session connection on
// port 5432, never the transaction pooler on 6543 which cannot run DDL safely.
const databaseUrl = process.env.DATABASE_URL!;

function isSupabasePooledUrl(connectionString: string): boolean {
  try {
    const url = new URL(connectionString);
    return url.port === "6543" || url.hostname.startsWith("aws-0-");
  } catch {
    return false;
  }
}

if (databaseUrl && isSupabasePooledUrl(databaseUrl)) {
  throw new Error(
    "DATABASE_URL must be the Supabase direct connection (port 5432) for Drizzle migrations; the transaction pooler (6543) cannot run DDL safely.",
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
