import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type PositionDetailsResponse,
  type PositionHistoryResponse,
  type PositionMarketResponse,
  type PositionScreenResponse,
  positionDetailsResponseSchema,
  positionHistoryQuerySchema,
  positionHistoryResponseSchema,
  positionIdParamSchema,
  positionMarketResponseSchema,
  positionScreenResponseSchema,
} from "@/shared/schemas";
import { PositionScreenService } from "./position-screen.service";

class PositionScreenIdDto extends createZodDto(positionIdParamSchema) {}
class PositionScreenDto extends createZodDto(positionScreenResponseSchema) {}
class PositionMarketDto extends createZodDto(positionMarketResponseSchema) {}
class PositionHistoryQueryDto extends createZodDto(positionHistoryQuerySchema) {}
class PositionHistoryDto extends createZodDto(positionHistoryResponseSchema) {}
class PositionDetailsDto extends createZodDto(positionDetailsResponseSchema) {}

@ApiTags("screens")
@Controller("screens/investments/positions/:id")
export class PositionScreenController {
  constructor(private readonly positionScreen: PositionScreenService) {}

  @Get()
  @ApiOperation({ summary: "Uma posição: cadastro, valor de hoje e o que preenche os formulários" })
  @ZodResponse({ type: PositionScreenDto })
  getPosition(
    @CurrentUser() userId: string,
    @Param() params: PositionScreenIdDto,
  ): Promise<PositionScreenResponse> {
    return this.positionScreen.getPosition(userId, params.id);
  }

  @Get("market")
  @RequiresFeature(PlanFeature.ASSET_PAGE)
  @ApiOperation({
    summary: "Cotação, desempenho, balanço e proventos do ativo da posição",
    description: "404 quando a posição não tem ativo com cotação (sem ticker ou listada nos EUA).",
  })
  @ZodResponse({ type: PositionMarketDto })
  getMarket(
    @CurrentUser() userId: string,
    @Param() params: PositionScreenIdDto,
  ): Promise<PositionMarketResponse> {
    return this.positionScreen.getMarket(userId, params.id);
  }

  @Get("history")
  @RequiresFeature(PlanFeature.ASSET_PAGE)
  @ApiOperation({ summary: "Gráfico de fechamento do ativo da posição, com o resumo do período" })
  @ZodResponse({ type: PositionHistoryDto })
  getHistory(
    @CurrentUser() userId: string,
    @Param() params: PositionScreenIdDto,
    @Query() query: PositionHistoryQueryDto,
  ): Promise<PositionHistoryResponse> {
    return this.positionScreen.getHistory(userId, params.id, query);
  }

  @Get("details")
  @ApiOperation({
    summary: "Fichas da posição: identificação, negociação, custos e risco",
    description: "Os dados de mercado só entram quando o plano inclui a página do ativo.",
  })
  @ZodResponse({ type: PositionDetailsDto })
  getDetails(
    @CurrentUser() userId: string,
    @Param() params: PositionScreenIdDto,
  ): Promise<PositionDetailsResponse> {
    return this.positionScreen.getDetails(userId, params.id);
  }
}
