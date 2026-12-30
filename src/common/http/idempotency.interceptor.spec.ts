import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { firstValueFrom, of, throwError } from "rxjs";
import { AppException, ErrorCode } from "@/common/errors";
import type { CacheService } from "@/infra/cache";
import {
  IDEMPOTENCY_KEYS_PER_DAY,
  IdempotencyInterceptor,
  SkipIdempotency,
  hashBody,
} from "./idempotency.interceptor";
import { memoryRateLimiter } from "./testing";

class MemoryCache {
  store = new Map<string, unknown>();
  get = jest.fn((key: string) => Promise.resolve(this.store.get(key) ?? null));
  set = jest.fn((key: string, value: unknown) => {
    this.store.set(key, structuredClone(value));
    return Promise.resolve();
  });
  setIfAbsent = jest.fn((key: string, value: unknown) => {
    if (this.store.has(key)) return Promise.resolve(false);
    this.store.set(key, structuredClone(value));
    return Promise.resolve(true);
  });
  delete = jest.fn((key: string) => {
    this.store.delete(key);
    return Promise.resolve();
  });
}

function setup() {
  const cache = new MemoryCache();
  const interceptor = new IdempotencyInterceptor(
    cache as unknown as CacheService,
    new Reflector(),
    memoryRateLimiter().limiter,
  );
  const call = (options: {
    key?: string;
    body?: unknown;
    method?: string;
    /** `null`: rota pública, sem usuário. */
    userId?: string | null;
    route?: string;
    path?: string;
    handler?: CallHandler;
    isSkipped?: boolean;
  }) => {
    const response = { statusCode: 200, headers: {} as Record<string, string> };
    const res = {
      setHeader: (name: string, value: string) => (response.headers[name] = value),
      status: (code: number) => (response.statusCode = code),
    };
    const req = {
      method: options.method ?? "POST",
      headers: options.key === undefined ? {} : { "idempotency-key": options.key },
      body: options.body ?? { amount: 100 },
      route: { path: options.route ?? "/v1/things" },
      path: options.path ?? options.route ?? "/v1/things",
      user: options.userId === null ? undefined : { userId: options.userId ?? "user-a" },
    };
    class Routes {
      route() {}

      @SkipIdempotency()
      streamingRoute() {}
    }
    const { route, streamingRoute } = Routes.prototype;
    const context = {
      getType: () => "http",
      getHandler: () => (options.isSkipped ? streamingRoute : route),
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    const handle = jest.fn(() => of({ id: Math.random() }));
    const next = options.handler ?? { handle };
    return {
      result: firstValueFrom(interceptor.intercept(context, next)),
      handle,
      response,
    };
  };
  return { cache, call };
}

async function expectConflict(promise: Promise<unknown>, reason: string) {
  const error = (await promise.catch((e: unknown) => e)) as AppException;
  expect(error).toBeInstanceOf(AppException);
  expect(error.code).toBe(ErrorCode.CONFLICT);
  expect(error.details).toEqual({ reason });
}

describe("IdempotencyInterceptor", () => {
  it("para no teto de chaves por conta no dia, sem afetar outra conta", async () => {
    const { call } = setup();
    for (let i = 0; i < IDEMPOTENCY_KEYS_PER_DAY.max; i += 1) await call({ key: `k${i}` }).result;
    const { handle, result } = call({ key: "uma-a-mais" });
    await expect(result).rejects.toMatchObject({ code: ErrorCode.RATE_LIMITED });
    expect(handle).not.toHaveBeenCalled();
    await expect(call({ key: "k1", userId: "user-b" }).result).resolves.toBeDefined();
  });

  it("ignora a chave nas rotas marcadas com @SkipIdempotency", async () => {
    const { cache, call } = setup();
    const { handle, result } = call({ key: "k1", isSkipped: true });
    await result;
    expect(handle).toHaveBeenCalledTimes(1);
    expect(cache.setIfAbsent).not.toHaveBeenCalled();
  });

  it("ignora requisições sem header ou que não são POST", async () => {
    const { cache, call } = setup();
    await call({}).result;
    await call({ key: "k1", method: "PATCH" }).result;
    expect(cache.setIfAbsent).not.toHaveBeenCalled();
  });

  it("devolve a mesma resposta na repetição sem executar o handler de novo", async () => {
    const { call } = setup();
    const first = call({ key: "k1" });
    const firstBody = await first.result;

    const second = call({ key: "k1" });
    await expect(second.result).resolves.toEqual(firstBody);
    expect(second.handle).not.toHaveBeenCalled();
    expect(second.response.headers["Idempotent-Replayed"]).toBe("true");
    expect(second.response.statusCode).toBe(201);
  });

  it("CONFLICT quando a mesma chave vem com outro body", async () => {
    const { call } = setup();
    await call({ key: "k1", body: { amount: 100 } }).result;
    await expectConflict(
      call({ key: "k1", body: { amount: 200 } }).result,
      "idempotency_key_reused",
    );
  });

  it("CONFLICT quando a primeira ainda está em execução", async () => {
    const { cache, call } = setup();
    cache.store.set("idempotency:user-a:POST:/v1/things:k1", {
      state: "processing",
      bodyHash: hashBody({ amount: 100 }),
    });
    await expectConflict(call({ key: "k1" }).result, "idempotency_in_progress");
  });

  it("escopa a chave por usuário e por rota", async () => {
    const { call } = setup();
    await call({ key: "k1" }).result;
    const otherUser = call({ key: "k1", userId: "user-b" });
    const otherRoute = call({ key: "k1", route: "/v1/others" });
    await otherUser.result;
    await otherRoute.result;
    expect(otherUser.handle).toHaveBeenCalledTimes(1);
    expect(otherRoute.handle).toHaveBeenCalledTimes(1);
  });

  it("a mesma chave em outro item da mesma rota é outra operação", async () => {
    const { call } = setup();
    const route = "/v1/positions/:id/movements";
    await call({ key: "k1", route, path: "/v1/positions/a/movements" }).result;
    const other = call({ key: "k1", route, path: "/v1/positions/b/movements" });
    await other.result;
    expect(other.handle).toHaveBeenCalledTimes(1);
  });

  it("rota pública não guarda a resposta (o login devolve tokens)", async () => {
    const { cache, call } = setup();
    await call({ key: "k1", userId: null }).result;
    expect(cache.store.size).toBe(0);
  });

  it("operação feita e cache fora do ar: responde e não deixa a repetição duplicar", async () => {
    const { cache, call } = setup();
    cache.set.mockRejectedValueOnce(new Error("Redis fora"));
    const first = call({ key: "k1" });
    await expect(first.result).resolves.toEqual({ id: expect.any(Number) as number });
    await expectConflict(call({ key: "k1" }).result, "idempotency_in_progress");
  });

  it("não guarda erro: libera a chave para nova tentativa", async () => {
    const { cache, call } = setup();
    const failing = { handle: () => throwError(() => new Error("falhou")) };
    await expect(call({ key: "k1", handler: failing }).result).rejects.toThrow("falhou");
    expect(cache.store.size).toBe(0);
    const retry = call({ key: "k1" });
    await retry.result;
    expect(retry.handle).toHaveBeenCalledTimes(1);
  });

  it("rejeita chave com formato inválido", () => {
    const { call } = setup();
    expect(() => call({ key: "tem espaço" })).toThrow(AppException);
  });

  it("hash do body não depende da ordem das chaves", () => {
    expect(hashBody({ a: 1, b: { c: 2, d: 3 } })).toBe(hashBody({ b: { d: 3, c: 2 }, a: 1 }));
    expect(hashBody({ a: 1 })).not.toBe(hashBody({ a: 2 }));
  });
});
