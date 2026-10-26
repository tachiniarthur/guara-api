import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { type DashboardResponse, dashboardResponseSchema } from "@/shared/schemas";
import { DashboardService } from "./dashboard.service";

class DashboardDto extends createZodDto(dashboardResponseSchema) {}

@ApiTags("dashboard")
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({
    summary: "Tela inicial numa chamada",
    description:
      "Blocos independentes: cada um traz `data` ou `data: null` com o `reason` (`not_connected`: depende de conta do Open Finance e o usuário não tem nenhuma; `unavailable`: a fonte falhou agora). Cache de 60 s por usuário.",
  })
  @ZodResponse({ type: DashboardDto })
  get(@CurrentUser() userId: string): Promise<DashboardResponse> {
    return this.dashboard.get(userId);
  }
}
