/**
 * HTTP comum dos clients externos: `fetch` injetável (os testes passam um falso) e erros
 * classificados, para os services decidirem o que vira `null` e o que vira erro.
 */

/** Token de injeção do `fetch` usado pelos clients. */
export const HTTP_FETCH = Symbol("HTTP_FETCH");
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type UpstreamErrorKind =
  /** O plano contratado não inclui o recurso (só onde o 403 quer dizer isso). */
  | "plan"
  | "not_found"
  | "rate_limited"
  | "auth"
  | "bad_request"
  /** Fora do ar, timeout, 5xx ou resposta que não é JSON. */
  | "unavailable";

export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    readonly kind: UpstreamErrorKind,
    readonly status: number | null,
    message: string,
    /** Código de erro do provedor, quando ele manda (ex.: Resend `rate_limit_exceeded`). */
    readonly code: string | null = null,
  ) {
    super(`${service}: ${message}`);
    this.name = "UpstreamError";
  }
}

export function isUpstreamError(
  error: unknown,
  ...kinds: UpstreamErrorKind[]
): error is UpstreamError {
  return error instanceof UpstreamError && (kinds.length === 0 || kinds.includes(error.kind));
}

/** Falha que vale tentar de novo mais tarde (rede, 5xx, 429). */
export const isRetryableUpstreamError = (error: unknown): boolean =>
  isUpstreamError(error, "unavailable", "rate_limited");

export function kindOf(status: number): UpstreamErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 400 && status < 500) return "bad_request";
  return "unavailable";
}

/** Só o código do erro, em formatos conhecidos (`{ name }`, `{ code }`, `{ errors: [{ code }] }`). */
function errorCodeOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const record = body as { name?: unknown; code?: unknown; errors?: unknown };
  if (typeof record.name === "string") return record.name;
  if (typeof record.code === "string") return record.code;
  if (Array.isArray(record.errors)) {
    const first = record.errors[0] as { code?: unknown } | undefined;
    if (typeof first?.code === "string") return first.code;
  }
  return null;
}

/** Chamada a um serviço externo com tempo máximo; falha de rede vira `UpstreamError`. */
export async function fetchUpstream(
  fetchFn: FetchFn,
  service: string,
  url: string,
  { timeoutMs = 10_000, ...init }: Omit<RequestInit, "signal"> & { timeoutMs?: number },
): Promise<Response> {
  try {
    return await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const reason = `falha de rede (${(error as Error).name})`;
    throw new UpstreamError(service, "unavailable", null, reason);
  }
}

/** Erro de uma resposta que não é 2xx. */
export function upstreamStatusError(
  service: string,
  status: number,
  { code = null, kind = kindOf(status) }: { code?: string | null; kind?: UpstreamErrorKind } = {},
): UpstreamError {
  return new UpstreamError(
    service,
    kind,
    status,
    `HTTP ${status}${code ? ` (${code})` : ""}`,
    code,
  );
}

interface RequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** O que um 403 quer dizer neste serviço (padrão: credencial sem permissão). */
  forbiddenKind?: UpstreamErrorKind;
}

/**
 * Requisição que devolve JSON. Nunca loga a URL completa (pode ter token) nem os corpos; do
 * corpo de erro só extrai o código.
 */
async function requestJson<T>(
  fetchFn: FetchFn,
  service: string,
  url: string,
  init: { method: "GET" | "POST"; body?: unknown },
  options: RequestOptions,
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetchUpstream(fetchFn, service, url, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    timeoutMs: options.timeoutMs,
  });
  if (!response.ok) {
    throw upstreamStatusError(service, response.status, {
      code: errorCodeOf(await response.json().catch(() => null)),
      kind: response.status === 403 ? options.forbiddenKind : undefined,
    });
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new UpstreamError(service, "unavailable", response.status, "resposta não é JSON");
  }
}

export function getJson<T>(
  fetchFn: FetchFn,
  service: string,
  url: string,
  options: RequestOptions = {},
): Promise<T> {
  return requestJson<T>(fetchFn, service, url, { method: "GET" }, options);
}

export function postJson<T>(
  fetchFn: FetchFn,
  service: string,
  url: string,
  body: unknown,
  options: RequestOptions = {},
): Promise<T> {
  return requestJson<T>(fetchFn, service, url, { method: "POST", body }, options);
}

/** `fetch` dos testes: qualquer chamada externa é um bug do teste. */
export const refuseFetch: FetchFn = (input) =>
  Promise.reject(new Error(`chamada externa bloqueada em teste: ${new URL(input).host}`));
