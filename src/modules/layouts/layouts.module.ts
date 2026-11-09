import { Module } from "@nestjs/common";
import { LayoutsController } from "./layouts.controller";
import { LayoutsRepository } from "./layouts.repository";
import { LayoutsService } from "./layouts.service";

/** Layout personalizado das telas (Início e Gastos). */
@Module({
  controllers: [LayoutsController],
  providers: [LayoutsService, LayoutsRepository],
})
export class LayoutsModule {}
