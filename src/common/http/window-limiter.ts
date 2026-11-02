import { AppException } from "@/common/errors";

/**
 * Limite de pedidos por chave numa janela de tempo, na memória do processo (uma instância hoje;
 * com mais de uma, trocar por Redis). Para rotas públicas que não podem virar lista de contas
 * nem testador de senhas.
 */
export class WindowLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Conta um pedido e lança `RATE_LIMITED` ao passar do máximo da janela. */
  hit(key: string, now = Date.now()): void {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      // Limpa janelas vencidas de vez em quando (o mapa não cresce sem fim).
      if (this.hits.size > 10_000) {
        for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
      }
      return;
    }
    entry.count += 1;
    if (entry.count > this.max) throw AppException.rateLimited();
  }
}
