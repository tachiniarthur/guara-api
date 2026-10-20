import { Global, Module } from "@nestjs/common";
import { ServiceDatabase } from "./database";

/** Banco do worker: conexão de serviço, sem RLS. Importado só pelo WorkerModule. */
@Global()
@Module({ providers: [ServiceDatabase], exports: [ServiceDatabase] })
export class ServiceDatabaseModule {}
