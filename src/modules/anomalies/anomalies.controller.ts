import { Body, Controller, Get, Param, Patch, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type Anomaly,
  type AnomalyListResponse,
  anomalyIdParamSchema,
  anomalyListQuerySchema,
  anomalyListResponseSchema,
  anomalySchema,
  updateAnomalyRequestSchema,
} from "@/shared/schemas";
import { AnomaliesService } from "./anomalies.service";

class AnomalyDto extends createZodDto(anomalySchema) {}
class AnomalyListDto extends createZodDto(anomalyListResponseSchema) {}
class AnomalyListQueryDto extends createZodDto(anomalyListQuerySchema) {}
class AnomalyIdParamDto extends createZodDto(anomalyIdParamSchema) {}
class UpdateAnomalyDto extends createZodDto(updateAnomalyRequestSchema) {}

@ApiTags("anomalies")
@Controller("anomalies")
export class AnomaliesController {
  constructor(private readonly anomalies: AnomaliesService) {}

  @Get()
  @ApiOperation({
    summary: "Compras fora do padrão, da mais recente à mais antiga",
    description: "As 200 marcadas por último, só das compras que o histórico do plano mostra.",
  })
  @ZodResponse({ type: AnomalyListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: AnomalyListQueryDto,
  ): Promise<AnomalyListResponse> {
    return this.anomalies.list(userId, query);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Responde se reconhece a compra",
    description:
      "`not_recognized` traz a orientação de falar com o banco; o app não contesta nada.",
  })
  @ZodResponse({ type: AnomalyDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: AnomalyIdParamDto,
    @Body() body: UpdateAnomalyDto,
  ): Promise<Anomaly> {
    return this.anomalies.update(userId, params.id, body);
  }
}
