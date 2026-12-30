import { BadRequestException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ZodValidationException } from "nestjs-zod";
import { z } from "zod";
import { AppException } from "./app.exception";
import { ErrorCode } from "./error-code";
import { toErrorResponse } from "./global-exception.filter";

describe("toErrorResponse", () => {
  it("mantém code, message e details de AppException", () => {
    const { status, body } = toErrorResponse(AppException.planLimitReached("ai_chat"));
    expect(status).toBe(403);
    expect(body.error).toEqual({
      code: ErrorCode.PLAN_LIMIT_REACHED,
      message: "Esse recurso não está disponível no seu plano.",
      details: { feature: "ai_chat" },
    });
  });

  it("converte erro do zod em VALIDATION_ERROR com os campos", () => {
    const result = z.object({ name: z.string(), age: z.number() }).safeParse({ age: "x" });
    expect(result.success).toBe(false);
    const { status, body } = toErrorResponse(new ZodValidationException(result.error));
    expect(status).toBe(422);
    expect(body.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    const details = body.error.details as { issues: { path: string }[] };
    expect(details.issues.map((issue) => issue.path).sort()).toEqual(["age", "name"]);
  });

  it("mapeia exceções HTTP do Nest para códigos estáveis", () => {
    expect(toErrorResponse(new UnauthorizedException()).body.error.code).toBe(
      ErrorCode.UNAUTHORIZED,
    );
    expect(toErrorResponse(new NotFoundException()).body.error.code).toBe(ErrorCode.NOT_FOUND);
    expect(toErrorResponse(new BadRequestException("x")).body.error.code).toBe(
      ErrorCode.BAD_REQUEST,
    );
  });

  it("corpo grande demais é recusa do pedido, não erro interno", () => {
    const tooLarge = Object.assign(new Error("request entity too large"), {
      status: 413,
      expose: true,
    });
    const { status, body } = toErrorResponse(tooLarge);
    expect(status).toBe(413);
    expect(body.error.code).toBe(ErrorCode.BAD_REQUEST);
  });

  it("esconde detalhes de erros inesperados", () => {
    const { status, body } = toErrorResponse(new Error("conexão com 10.0.0.1 falhou"));
    expect(status).toBe(500);
    expect(body.error).toEqual({
      code: ErrorCode.INTERNAL_ERROR,
      message: expect.any(String),
      details: null,
    });
    expect(JSON.stringify(body)).not.toContain("10.0.0.1");
  });
});
