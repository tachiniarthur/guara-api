import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { createTestApp } from "./utils/test-app";

describe("GET /v1/health (e2e)", () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it("é público e confirma banco e Redis", async () => {
    const response = await request(app.getHttpServer()).get("/v1/health").expect(200);
    expect(response.body).toEqual({ status: "ok", checks: { database: "up", redis: "up" } });
    expect(response.headers["x-content-type-options"]).toBe("nosniff"); // helmet
  });

  it("rota inexistente devolve o formato padrão de erro", async () => {
    const response = await request(app.getHttpServer()).get("/v1/nao-existe").expect(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String), details: null },
    });
  });

  it("rotas fora do prefixo /v1 não existem", async () => {
    await request(app.getHttpServer()).get("/health").expect(404);
  });
});
