import { DrizzleQueryError } from "drizzle-orm";
import pino from "pino";
import { Writable } from "node:stream";
import { buildPinoOptions } from "./pino-options";
import { REDACTED, isSensitiveKey, redactDeep } from "./redact";

function captureLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const logger = pino(buildPinoOptions({ level: "info", pretty: false }), stream);
  return { logger, output: () => lines.join("") };
}

describe("redação de logs", () => {
  it("remove description e content em qualquer profundidade", () => {
    const { logger, output } = captureLogger();
    logger.info(
      {
        transaction: { id: "t1", description: "PIX para Fulano", amountCents: 1000 },
        chat: { messages: [{ role: "user", content: "meu salário é 10 mil" }] },
        deep: { a: { b: { c: { description: "segredo" } } } },
      },
      "teste",
    );
    const out = output();
    expect(out).not.toContain("PIX para Fulano");
    expect(out).not.toContain("meu salário");
    expect(out).not.toContain("segredo");
    expect(out).toContain('"id":"t1"');
    expect(out).toContain('"amountCents":1000');
  });

  it("remove authorization, tokens e chaves de API", () => {
    const { logger, output } = captureLogger();
    logger.info({
      req: { headers: { authorization: "Bearer eyJabc", cookie: "sb=1", host: "api" } },
      accessToken: "at-123",
      refresh_token: "rt-456",
      apiKey: "sk-789",
      ANTHROPIC_API_KEY: "sk-ant-000",
      clientSecret: "cs-111",
    });
    const out = output();
    for (const secret of ["eyJabc", "sb=1", "at-123", "rt-456", "sk-789", "sk-ant-000", "cs-111"]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('"host":"api"');
  });

  it("redige campos sensíveis dentro de erros", () => {
    const error = Object.assign(new Error("falhou"), { token: "tk-1", context: { content: "x" } });
    const copy = redactDeep({ err: error }) as { err: Record<string, unknown> };
    expect(copy.err.message).toBe("falhou");
    expect(copy.err.token).toBe(REDACTED);
    expect(copy.err.context).toEqual({ content: REDACTED });
  });

  it("nunca mostra os valores de uma consulta que falhou", () => {
    const postgresError = Object.assign(new Error('valor "PIX para Fulano" recusado'), {
      code: "23505",
      severity: "ERROR",
      detail: "Key (note)=(PIX para Fulano) already exists.",
      constraint_name: "notes_unique",
    });
    const error = new DrizzleQueryError(
      "insert into notes values ($1)",
      ["PIX para Fulano"],
      postgresError,
    );
    const { logger, output } = captureLogger();
    logger.error({ err: error }, "erro direto");
    logger.error(error);
    logger.error({ exception: { cause: error } }, "aninhado");
    logger.error(postgresError);
    expect(output()).not.toContain("Fulano");
    expect(output()).toContain("insert into notes");
    expect(output()).toContain("notes_unique");
    expect(output()).toContain("redact.spec");
  });

  it("o mesmo objeto citado duas vezes sai inteiro nas duas", () => {
    const account = { id: "a" };
    expect(redactDeep({ from: account, to: account })).toEqual({ from: account, to: account });
  });

  it("lida com referências circulares", () => {
    const value: Record<string, unknown> = { name: "a" };
    value.self = value;
    expect(redactDeep(value)).toEqual({ name: "a", self: "[Circular]" });
  });

  it.each(["description", "Content", "x-api-key", "accessToken", "ENCRYPTION_KEY", "password"])(
    "%p é sensível",
    (key) => expect(isSensitiveKey(key)).toBe(true),
  );

  it.each(["id", "amountCents", "userId", "createdAt", "keyword"])("%p não é sensível", (key) =>
    expect(isSensitiveKey(key)).toBe(false),
  );
});
