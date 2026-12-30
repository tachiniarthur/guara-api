/**
 * Redação de dados sensíveis nos logs.
 *
 * Duas camadas:
 * 1. `REDACT_PATHS` (fast-redact do pino) para caminhos conhecidos, como os headers da requisição.
 * 2. `redactDeep` para qualquer chave sensível em qualquer profundidade do objeto logado.
 *    Descrição de lançamento (`description`) e mensagem do chat (`content`) nunca podem aparecer.
 */
export const REDACTED = "[REDACTED]";

export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'req.headers["idempotency-key"]',
  'res.headers["set-cookie"]',
];

const EXACT_KEYS = new Set(["description", "content", "authorization", "cookie", "set-cookie"]);
const PATTERN =
  /token|secret|password|passwd|api[-_]?key|private[-_]?key|encryption[-_]?key|credential|cpf/i;

export function isSensitiveKey(key: string): boolean {
  return EXACT_KEYS.has(key.toLowerCase()) || PATTERN.test(key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/** Erro de consulta do Drizzle: a mensagem e o stack trazem os parâmetros (dados da pessoa). */
interface QueryError extends Error {
  query: string;
  params: unknown;
  cause?: unknown;
}

const isQueryError = (error: Error): error is QueryError => "query" in error && "params" in error;

/** Erro do Postgres: `message`, `detail` e `where` podem citar o valor recusado. */
interface PostgresError extends Error {
  code: string;
  severity: string;
}

const isPostgresError = (error: Error): error is PostgresError =>
  "code" in error && "severity" in error;

const POSTGRES_ERROR_FIELDS = ["code", "severity", "schema_name", "table_name", "constraint_name"];

/** Só as linhas de chamada do stack: as primeiras repetem a mensagem. */
const stackFramesOf = (error: Error): string | undefined =>
  error.stack
    ?.split("\n")
    .filter((line) => /^\s+at /.test(line))
    .join("\n");

/** Mensagem de um erro que pode ir para o log (a dos erros de banco cita os valores). */
export function safeErrorMessage(error: Error): string {
  if (isQueryError(error)) return "Failed query";
  return isPostgresError(error) ? `Postgres ${error.code}` : error.message;
}

/** O que um erro de banco pode mostrar no log: a consulta e o código, nunca os valores. */
function redactDatabaseError(error: QueryError | PostgresError): Record<string, unknown> {
  if (isQueryError(error)) {
    return {
      type: "DrizzleQueryError",
      message: safeErrorMessage(error),
      query: error.query,
      stack: stackFramesOf(error),
      cause: redactDeep(error.cause),
    };
  }
  const fields = Object.entries(error).filter(([key]) => POSTGRES_ERROR_FIELDS.includes(key));
  return {
    type: "PostgresError",
    message: safeErrorMessage(error),
    stack: stackFramesOf(error),
    ...Object.fromEntries(fields),
  };
}

/**
 * Copia o valor trocando o conteúdo das chaves sensíveis por `[REDACTED]`. Percorre só objetos
 * simples, arrays e erros (sem tocar em streams ou requisições, que têm serializers próprios).
 */
export function redactDeep(value: unknown, ancestors: readonly object[] = []): unknown {
  if (value === null || typeof value !== "object") return value;
  if (ancestors.includes(value)) return "[Circular]";
  const path = [...ancestors, value];

  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, path));
  }

  if (value instanceof Error) {
    if (isQueryError(value) || isPostgresError(value)) return redactDatabaseError(value);
    const copy: Record<string, unknown> = { type: value.name, message: value.message };
    if (value.stack) copy.stack = value.stack;
    for (const [key, item] of Object.entries(value)) {
      copy[key] = isSensitiveKey(key) ? REDACTED : redactDeep(item, path);
    }
    return copy;
  }

  if (!isPlainObject(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = isSensitiveKey(key) ? REDACTED : redactDeep(item, path);
  }
  return result;
}
