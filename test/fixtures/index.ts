import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Lê um fixture JSON de `test/fixtures` (ex.: "brapi/quote-petr4.json"). */
export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(join(__dirname, name), "utf8")) as T;
}

/** Resposta HTTP com corpo JSON, para os `fetch` falsos. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
