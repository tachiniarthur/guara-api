import { Injectable, Logger } from "@nestjs/common";
import { CacheService } from "@/infra/cache";
import { Database } from "@/infra/database";
import type { HealthResponse } from "@/shared/schemas";

const CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly database: Database,
    private readonly cache: CacheService,
  ) {}

  async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      this.probe("database", () => this.database.ping()),
      this.probe("redis", () => this.cache.ping()),
    ]);
    return {
      status: database === "up" && redis === "up" ? "ok" : "error",
      checks: { database, redis },
    };
  }

  private async probe(name: string, fn: () => Promise<void>): Promise<"up" | "down"> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        fn(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
        }),
      ]);
      return "up";
    } catch (error) {
      this.logger.warn({ dependency: name, err: error }, "health check falhou");
      return "down";
    } finally {
      clearTimeout(timer);
    }
  }
}
