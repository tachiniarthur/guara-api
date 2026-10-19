import { Global, Module } from "@nestjs/common";
import { ToolRegistry } from "./tool-registry";

/** Base dos assistentes: por enquanto só o registro de tools. */
@Global()
@Module({ providers: [ToolRegistry], exports: [ToolRegistry] })
export class AiModule {}
