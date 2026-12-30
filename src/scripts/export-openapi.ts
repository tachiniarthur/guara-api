import { writeFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "@/app.module";
import { buildOpenApiDocument } from "@/bootstrap/swagger";
import { API_PREFIX } from "@/bootstrap/configure-http-app";

/**
 * Grava o contrato HTTP (OpenAPI) num arquivo, sem abrir porta nem usar banco: os fronts geram os
 * tipos e os schemas a partir dele. Uso: `pnpm openapi:export` (destino opcional como argumento).
 */
async function exportOpenApi(): Promise<void> {
  const target = process.argv[2] ?? "openapi.json";
  const app = await NestFactory.create(AppModule, { logger: ["error"], preview: true });
  app.setGlobalPrefix(API_PREFIX);
  writeFileSync(target, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
  await app.close();
}

void exportOpenApi();
