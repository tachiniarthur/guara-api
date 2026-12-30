import type { Queue } from "bullmq";
import type { AppConfig } from "@/config";
import type { CacheService } from "@/infra/cache";
import type { FetchPricesJobData } from "@/infra/queue";
import { PriceFetchRequester } from "./price-fetch.requester";

const events = { waitUntilReady: jest.fn(() => Promise.resolve()), close: jest.fn() };
jest.mock("bullmq", () => ({
  ...jest.requireActual<object>("bullmq"),
  QueueEvents: jest.fn(() => events),
}));

function setup(finish: () => Promise<unknown>) {
  const asked = new Map<string, unknown>();
  const cache = {
    get: jest.fn((key: string) => Promise.resolve(asked.get(key) ?? null)),
    set: jest.fn((key: string, value: unknown) => Promise.resolve(void asked.set(key, value))),
  };
  const queue = { add: jest.fn(() => Promise.resolve({ waitUntilFinished: jest.fn(finish) })) };
  const requester = new PriceFetchRequester(
    queue as unknown as Queue<FetchPricesJobData>,
    { get: () => "redis://localhost" } as unknown as AppConfig,
    cache as unknown as CacheService,
  );
  return { requester, queue, cache };
}

describe("PriceFetchRequester", () => {
  beforeEach(() => jest.clearAllMocks());

  it("não repete o mesmo pedido logo depois, tenha dado certo ou não", async () => {
    const { requester, queue } = setup(() => Promise.reject(new Error("tempo esgotado")));
    await expect(requester.request({ fxCurrent: true })).resolves.toBe(false);
    await expect(requester.request({ fxCurrent: true })).resolves.toBe(false);
    expect(queue.add).toHaveBeenCalledTimes(1);
    // Outro pedido sai normalmente.
    await requester.request({ fxDays: ["2026-11-04"] });
    expect(queue.add).toHaveBeenCalledTimes(2);
  });

  it("o pedido recusado não renova o prazo do primeiro", async () => {
    const { requester, cache } = setup(() => Promise.resolve());
    await requester.request({ fxCurrent: true });
    await requester.request({ fxCurrent: true });
    expect(cache.set).toHaveBeenCalledTimes(1);
  });

  it("com o cache fora, o pedido ainda vai ao worker", async () => {
    const { requester, cache, queue } = setup(() => Promise.resolve());
    cache.get.mockRejectedValueOnce(new Error("redis fora"));
    await expect(requester.request({ fxCurrent: true })).resolves.toBe(true);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it("conexão de eventos que falhou não fica guardada", async () => {
    const { requester } = setup(() => Promise.resolve());
    events.waitUntilReady.mockRejectedValueOnce(new Error("redis fora"));
    await expect(requester.request({ fxCurrent: true })).resolves.toBe(false);
    expect(events.close).toHaveBeenCalledTimes(1);
    await expect(requester.request({ fxDays: ["2026-11-04"] })).resolves.toBe(true);
    await requester.onApplicationShutdown();
    expect(events.close).toHaveBeenCalledTimes(2);
  });
});
