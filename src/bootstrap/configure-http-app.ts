import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { z } from "zod";
import { AppConfig } from "@/config";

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

function setupSwagger(app: INestApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("Guará API")
      .setDescription("API do Guará. Autenticação via JWT do Supabase Auth (Bearer).")
      .setVersion("1")
      .addBearerAuth()
      .addSecurityRequirements("bearer")
      .build(),
  );
  SwaggerModule.setup("docs", app, cleanupOpenApiDoc(document));
}
