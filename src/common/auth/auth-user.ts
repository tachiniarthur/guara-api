import type { Request } from "express";
import type { JWTPayload } from "jose";

/** Usuário autenticado, extraído do JWT do Supabase Auth. */
export interface AuthUser {
  userId: string;
  email: string | null;
  role: string;
  /** Claims completas do token, repassadas ao Postgres pelo `withUser()`. */
  claims: JWTPayload;
}

export type AuthenticatedRequest = Request & { user?: AuthUser };
