import { Global, Module } from "@nestjs/common";
import { Database } from "./database";

/** Banco do processo HTTP (`Database.withUser()`, com RLS). */
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
