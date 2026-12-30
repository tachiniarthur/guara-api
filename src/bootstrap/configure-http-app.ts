import type { INestApplication } from "@nestjs/common";
import helmet from "helmet";
import { z } from "zod";
import { AppConfig } from "@/config";
import { setupSwagger } from "./swagger";

export const API_PREFIX = "v1";

/**
 * Configuração HTTP compartilhada entre o `main.ts` e os testes e2e, para que os testes
 * exercitem exatamente o mesmo pipeline (prefixo, helmet, CORS).
 */
export function configureHttpApp(app: INestApplication): void {
  const config = app.get(AppConfig);

  // Mensagens de validação do zod em pt-BR (vão em `details` do VALIDATION_ERROR).
  z.config(z.locales.pt());

  app.setGlobalPrefix(API_PREFIX);
  // Atrás do proxy da hospedagem (Render): o IP do cliente vem do primeiro salto do
  // X-Forwarded-For (limite de pedidos por IP nas rotas públicas).
  (app.getHttpAdapter().getInstance() as { set(key: string, value: unknown): void }).set(
    "trust proxy",
    1,
  );
  app.use(helmet());
  app.enableCors({
    origin: config.get("CORS_ORIGINS"),
    credentials: true,
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
  });
  app.enableShutdownHooks();

  if (!config.isProduction) {
    setupSwagger(app);
  }
}
