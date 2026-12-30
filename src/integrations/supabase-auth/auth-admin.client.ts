import { Inject, Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";
import { type FetchFn, HTTP_FETCH, fetchUpstream, upstreamStatusError } from "../http";

/**
 * Administração de usuários do Supabase Auth com a service role (só a API usa). Hoje só a
 * exclusão da conta (E17): apagar o usuário em `auth.users` apaga em cascata todas as tabelas
 * dele na API.
 */
export abstract class AuthAdminClient {
  /** Apaga o usuário. Usuário que já não existe não é erro (idempotente). */
  abstract deleteUser(userId: string): Promise<void>;
}

const SERVICE = "supabase-auth";

@Injectable()
export class SupabaseAuthAdminClient extends AuthAdminClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    config: AppConfig,
    @Inject(HTTP_FETCH) private readonly fetchFn: FetchFn,
  ) {
    super();
    this.baseUrl = `${config.get("SUPABASE_URL").replace(/\/$/, "")}/auth/v1`;
    const key = config.get("SUPABASE_SERVICE_ROLE_KEY");
    this.headers = { Authorization: `Bearer ${key}`, apikey: key };
  }

  async deleteUser(userId: string): Promise<void> {
    const url = `${this.baseUrl}/admin/users/${encodeURIComponent(userId)}`;
    const response = await fetchUpstream(this.fetchFn, SERVICE, url, {
      method: "DELETE",
      headers: this.headers,
    });
    if (response.ok || response.status === 404) return;
    throw upstreamStatusError(SERVICE, response.status);
  }
}
