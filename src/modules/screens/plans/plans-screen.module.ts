import { Module } from "@nestjs/common";
import { ConnectionsModule } from "@/modules/connections/connections.module";
import { PlansScreenController } from "./plans-screen.controller";
import { PlansScreenService } from "./plans-screen.service";

@Module({
  imports: [ConnectionsModule],
  controllers: [PlansScreenController],
  providers: [PlansScreenService],
})
export class PlansScreenModule {}
