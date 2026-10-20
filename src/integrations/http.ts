/**
 * HTTP comum dos clients externos: `fetch` injetável (os testes passam um falso) e erros
 * classificados, para os services decidirem o que vira `null` e o que vira erro.
 */

/** Token de injeção do `fetch` usado pelos clients. */
export const HTTP_FETCH = Symbol("HTTP_FETCH");
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type UpstreamErrorKind =
  /** O plano contratado não inclui o recurso (ex.: Brapi 403). */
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

function kindOf(status: number): UpstreamErrorKind {
  if (status === 401) return "auth";
  if (status === 403) return "plan";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 400 && status < 500) return "bad_request";
  return "unavailable";
}

/**
 * GET que devolve JSON. Nunca loga a URL completa (pode ter token) nem o corpo da resposta.
 */
export async function getJson<T>(
  fetchFn: FetchFn,
  service: string,
  url: string,
  options: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json", ...options.headers },
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch (error) {
    throw new UpstreamError(
      service,
      "unavailable",
      null,
      `falha de rede (${(error as Error).name})`,
    );
  }
  if (!response.ok) {
    throw new UpstreamError(
      service,
      kindOf(response.status),
      response.status,
      `HTTP ${response.status}`,
    );
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new UpstreamError(service, "unavailable", response.status, "resposta não é JSON");
  }
}

/** `fetch` dos testes: qualquer chamada externa é um bug do teste. */
export const refuseFetch: FetchFn = (input) =>
  Promise.reject(new Error(`chamada externa bloqueada em teste: ${new URL(input).host}`));
