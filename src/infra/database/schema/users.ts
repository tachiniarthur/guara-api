import { pgTable, text } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/** Perfil do usuário (1:1 com auth.users). Criado na primeira chamada de `GET /v1/me`. */
export const profiles = pgTable(
  "profiles",
  {
    userId: userIdColumn().primaryKey(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    ...timestamps,
  },
  (t) => ownerPolicies("profiles", t.userId),
).enableRLS();

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
