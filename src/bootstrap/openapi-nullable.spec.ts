import type { OpenAPIObject } from "@nestjs/swagger";
import { fixNullableTypes, markNullableProperties } from "./openapi-nullable";

describe("campos opcionais no contrato OpenAPI", () => {
  it("texto opcional lido como lista volta a ser texto; lista de verdade continua lista", () => {
    const document = {
      components: {
        schemas: {
          Me: {
            type: "object",
            properties: {
              name: { type: "array", items: { type: "string" }, "x-nestjs_zod-empty-type": true },
              tags: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    } as unknown as OpenAPIObject;
    markNullableProperties(document);
    expect(document.components?.schemas?.Me).toMatchObject({
      properties: {
        name: { type: "string", nullable: true },
        tags: { type: "array", items: { type: "string" } },
      },
    });
  });

  it('troca ["string", "null"] por nullable em qualquer nível', () => {
    expect(fixNullableTypes({ items: { type: ["string", "null"] } })).toEqual({
      items: { type: "string", nullable: true },
    });
  });
});
