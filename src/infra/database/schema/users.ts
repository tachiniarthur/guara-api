import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { ownerPolicies, timestamps, userIdColumn } from "./_shared";

/** Perfil do usuário (1:1 com auth.users). Criado na primeira chamada de `GET /v1/me`. */
export const profiles = pgTable(
  "profiles",
  {
    userId: userIdColumn().primaryKey(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    /** CPF cifrado (AES-GCM, amarrado ao usuário). Só a API decifra. */
    cpfEncrypted: text("cpf_encrypted"),
    /** Índice cego (HMAC) do CPF: garante um CPF por conta e permite entrar com ele. */
    cpfHash: text("cpf_hash"),
    /** Quando um banco conectado pelo Open Finance confirmou que o CPF é do titular. */
    cpfVerifiedAt: timestamp("cpf_verified_at", { withTimezone: true, mode: "date" }),
    /** Celular com DDD em E.164 (+5511987654321), informado ao criar a conta. */
    phone: text("phone"),
    ...timestamps,
  },
  (t) => [
    ...ownerPolicies("profiles", t.userId),
    uniqueIndex("profiles_cpf_hash_key").on(t.cpfHash),
  ],
).enableRLS();

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;
