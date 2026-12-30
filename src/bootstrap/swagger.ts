import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { fixNullableTypes, markNullableProperties } from "./openapi-nullable";

/** Contrato da API (OpenAPI) a partir dos DTOs: fonte única dos tipos dos fronts. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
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
  markNullableProperties(document);
  return fixNullableTypes(cleanupOpenApiDoc(document));
}

/** Página `/docs` com o contrato. Só fora de produção. */
export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup("docs", app, buildOpenApiDocument(app));
}
