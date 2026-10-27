import { BullModule } from "@nestjs/bullmq";
import { Global, Module } from "@nestjs/common";
import { QueueConnection, QueueConnectionModule } from "./queue-connection";
import { QueueName } from "./queue-names";
import { DEFAULT_JOB_OPTIONS } from "./queue.options";
import { SystemQueueProducer } from "./system.producer";

const queues = Object.values(QueueName).map((name) => ({ name }));

/**
 * Conexão do BullMQ e registro de todas as filas, com os producers. Usado pelos dois processos.
 * Os processors ficam fora daqui e são registrados só no WorkerModule.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [QueueConnectionModule],
      inject: [QueueConnection],
      useFactory: (queue: QueueConnection) => ({
        connection: queue.client,
        prefix: "guara",
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    BullModule.registerQueue(...queues),
  ],
  providers: [SystemQueueProducer],
  exports: [BullModule, SystemQueueProducer],
})
export class QueueModule {}
