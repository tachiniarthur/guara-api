import type { INestApplicationContext } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { QueueEvents } from "bullmq";
import { AppConfig } from "@/config";
import { QueueName, SystemQueueProducer } from "@/infra/queue";
import { WorkerModule } from "@/worker.module";

describe("fila system (e2e)", () => {
  let worker: INestApplicationContext;
  let events: QueueEvents;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker = await moduleRef.createNestApplication({ logger: ["error", "warn"] }).init();
    events = new QueueEvents(QueueName.SYSTEM, {
      connection: { url: worker.get(AppConfig).get("REDIS_URL") },
      prefix: "guara",
    });
    await events.waitUntilReady();
  });

  afterAll(async () => {
    await events.close();
    await worker.close();
  });

  it("o job ping é produzido e processado pelo worker", async () => {
    const job = await worker.get(SystemQueueProducer).ping();
    expect(job.opts.attempts).toBe(5);
    expect(job.opts.backoff).toEqual({ type: "exponential", delay: 5000 });

    await expect(job.waitUntilFinished(events, 10_000)).resolves.toEqual({
      pong: true,
      requestedAt: job.data.requestedAt,
    });
  });
});
