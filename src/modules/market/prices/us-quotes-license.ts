import { Injectable } from "@nestjs/common";
import { AppConfig } from "@/config";

/**
 * Quem pede a cotação: o id do usuário ou `WORKER_VIEWER` (o worker já filtra as posições dos
 * usuários liberados). Ids são uuids, então não colidem com "worker".
 */
export type PriceViewer = string;
export const WORKER_VIEWER: PriceViewer = "worker";

/**
 * Trava de licença das cotações dos EUA. O plano gratuito da Twelve Data é só para uso interno,
 * sem exibir a terceiros: com `TWELVE_DATA_LICENSE=dev`, só os usuários de
 * `TWELVE_DATA_ALLOWED_USER_IDS` recebem cotação (os demais, `null`, sem gastar crédito).
 * `commercial` (plano pago com licença de exibição) libera todos.
 */
@Injectable()
export class UsQuotesLicense {
  private readonly commercial: boolean;
  private readonly allowed: ReadonlySet<string>;

  constructor(config: AppConfig) {
    this.commercial = config.get("TWELVE_DATA_LICENSE") === "commercial";
    this.allowed = new Set(config.get("TWELVE_DATA_ALLOWED_USER_IDS"));
  }

  /** Lista de usuários liberados, ou `null` quando todos estão (licença comercial). */
  get allowlist(): string[] | null {
    return this.commercial ? null : [...this.allowed];
  }

  allows(viewer: PriceViewer): boolean {
    return this.commercial || viewer === WORKER_VIEWER || this.allowed.has(viewer);
  }
}
