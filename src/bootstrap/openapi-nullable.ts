import type { OpenAPIObject } from "@nestjs/swagger";

/**
 * O zod 4 escreve um texto opcional como `type: ["string", "null"]`. O `@nestjs/swagger` lê lista
 * como "vetor de" e o contrato saía dizendo que o campo é uma lista de textos; o `nestjs-zod`, por
 * sua vez, só converte `anyOf` para o `nullable` do OpenAPI 3.0. Estas duas passagens consertam os
 * dois casos.
 */

/** Marca que o `nestjs-zod` deixa na propriedade cujo `type` não era um texto. */
const EMPTY_TYPE_MARK = "x-nestjs_zod-empty-type";

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `["string", "null"]`, em qualquer ordem. */
const isNullableType = (type: unknown): type is string[] =>
  Array.isArray(type) && type.length === 2 && type.includes("null");

/** Antes do `cleanupOpenApiDoc`, que apaga a marca: desfaz o falso vetor no primeiro nível. */
export function markNullableProperties(document: OpenAPIObject): void {
  for (const schema of Object.values(document.components?.schemas ?? {})) {
    const properties = "properties" in schema ? schema.properties : undefined;
    for (const property of Object.values<unknown>(properties ?? {})) {
      if (!isObject(property) || !property[EMPTY_TYPE_MARK]) continue;
      if (property.type !== "array" || !isObject(property.items)) continue;
      property.type = property.items.type;
      property.nullable = true;
      delete property.items;
      delete property[EMPTY_TYPE_MARK];
    }
  }
}

/** Troca `type: ["string", "null"]` por `type: "string", nullable: true` em qualquer nível. */
export function fixNullableTypes<T>(node: T): T {
  if (Array.isArray(node)) {
    node.forEach(fixNullableTypes);
  } else if (isObject(node)) {
    const { type } = node;
    if (isNullableType(type)) {
      Object.assign(node, { type: type.find((name) => name !== "null"), nullable: true });
    }
    Object.values(node).forEach(fixNullableTypes);
  }
  return node;
}
