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

/**
 * Copia o valor trocando o conteúdo das chaves sensíveis por `[REDACTED]`. Percorre só objetos
 * simples, arrays e erros (sem tocar em streams ou requisições, que têm serializers próprios).
 */
export function redactDeep(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, seen));
  }

  if (value instanceof Error) {
    const copy: Record<string, unknown> = { type: value.name, message: value.message };
    if (value.stack) copy.stack = value.stack;
    for (const [key, item] of Object.entries(value)) {
      copy[key] = isSensitiveKey(key) ? REDACTED : redactDeep(item, seen);
    }
    return copy;
  }

  if (!isPlainObject(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = isSensitiveKey(key) ? REDACTED : redactDeep(item, seen);
  }
  return result;
}
