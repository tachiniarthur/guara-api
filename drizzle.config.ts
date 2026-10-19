import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

if (existsSync(".env")) process.loadEnvFile(".env");

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL não definida (copie o .env.example para .env)");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/infra/database/schema/index.ts",
  out: "./src/infra/database/migrations",
  dbCredentials: { url },
  schemaFilter: ["public"],
  // Papéis do Supabase (authenticated, anon...) já existem: o drizzle-kit não tenta criá-los.
  entities: { roles: { provider: "supabase" } },
  migrations: { schema: "drizzle", table: "__drizzle_migrations" },
  strict: true,
  verbose: true,
});
