import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import {
  type AllocationResponse,
  type DuplicatePositionsResponse,
  type EvolutionResponse,
  type ExposureResponse,
  type InvestmentSummaryResponse,
  type MovementResponse,
  type Position,
  type PositionListResponse,
  type PositionPreviewResponse,
  allocationResponseSchema,
  createMovementRequestSchema,
  createPositionRequestSchema,
  duplicatePositionsResponseSchema,
  evolutionQuerySchema,
  evolutionResponseSchema,
  exposureResponseSchema,
  investmentSummaryResponseSchema,
  movementResponseSchema,
  positionIdParamSchema,
  positionListQuerySchema,
  positionListResponseSchema,
  positionPreviewResponseSchema,
  positionSchema,
  updatePositionRequestSchema,
} from "@/shared/schemas";
import { InvestmentsService } from "./investments.service";
import { MovementsService } from "./movements.service";
import { PositionsService } from "./positions.service";

class PositionDto extends createZodDto(positionSchema) {}
class PositionListDto extends createZodDto(positionListResponseSchema) {}
class PositionListQueryDto extends createZodDto(positionListQuerySchema) {}
class PositionIdParamDto extends createZodDto(positionIdParamSchema) {}
class CreatePositionDto extends createZodDto(createPositionRequestSchema) {}
class UpdatePositionDto extends createZodDto(updatePositionRequestSchema) {}
class PositionPreviewDto extends createZodDto(positionPreviewResponseSchema) {}
class CreateMovementDto extends createZodDto(createMovementRequestSchema) {}
class MovementResponseDto extends createZodDto(movementResponseSchema) {}
class SummaryDto extends createZodDto(investmentSummaryResponseSchema) {}
class EvolutionQueryDto extends createZodDto(evolutionQuerySchema) {}
class EvolutionDto extends createZodDto(evolutionResponseSchema) {}
class AllocationDto extends createZodDto(allocationResponseSchema) {}
class ExposureDto extends createZodDto(exposureResponseSchema) {}
class DuplicatePositionsDto extends createZodDto(duplicatePositionsResponseSchema) {}

@ApiTags("investments")
@Controller("investments")
export class InvestmentsController {
  constructor(
    private readonly investments: InvestmentsService,
    private readonly positions: PositionsService,
    private readonly movements: MovementsService,
  ) {}

  @Get("summary")
  @ApiOperation({
    summary: "Resumo: investido, rentabilidade, aportes do ano e patrimônio total com bens",
  })
  @ZodResponse({ type: SummaryDto })
  summary(@CurrentUser() userId: string): Promise<InvestmentSummaryResponse> {
    return this.investments.summary(userId);
  }

  @Get("evolution")
  @ApiOperation({
    summary: "Evolução do patrimônio investido (6m, 12m ou tudo) comparada ao CDI",
    description: "Rentabilidade por cotas: aportes e resgates não contam como ganho.",
  })
  @ZodResponse({ type: EvolutionDto })
  evolution(
    @CurrentUser() userId: string,
    @Query() query: EvolutionQueryDto,
  ): Promise<EvolutionResponse> {
    return this.investments.evolution(userId, query);
  }

  @Get("allocation")
  @ApiOperation({
    summary: "Alocação atual × alvo do perfil, por classe",
    description: "Texto neutro: descreve a diferença, nunca recomenda um ativo. Bens não entram.",
  })
  @ZodResponse({ type: AllocationDto })
  allocation(@CurrentUser() userId: string): Promise<AllocationResponse> {
    return this.investments.allocation(userId);
  }

  @Get("exposure")
  @ApiOperation({ summary: "Exposição por país: Brasil, exterior e sem país definido" })
  @ZodResponse({ type: ExposureDto })
  exposure(@CurrentUser() userId: string): Promise<ExposureResponse> {
    return this.investments.exposure(userId);
  }

  @Get("positions")
  @ApiOperation({ summary: "Posições em lista ou agrupadas por classe" })
  @ZodResponse({ type: PositionListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: PositionListQueryDto,
  ): Promise<PositionListResponse> {
    return this.investments.list(userId, query);
  }

  @Get("duplicates")
  @ApiOperation({
    summary: "Posições duplicadas: cadastro manual igual a uma do Open Finance",
    description:
      "Com ticker, o mesmo ticker na mesma bolsa; sem ticker, o mesmo tipo e nome, ou o mesmo " +
      "emissor e vencimento. Manual mantido separado não aparece.",
  })
  @ZodResponse({ type: DuplicatePositionsDto })
  duplicates(@CurrentUser() userId: string): Promise<DuplicatePositionsResponse> {
    return this.investments.duplicates(userId);
  }

  @Post("positions/:id/keep-separate")
  @HttpCode(204)
  @ApiOperation({
    summary: "Mantém o cadastro manual separado da posição igual do Open Finance",
    description: "Ele para de aparecer em `/duplicates`. Só para posição manual (409 nas outras).",
  })
  keepSeparate(@CurrentUser() userId: string, @Param() params: PositionIdParamDto): Promise<void> {
    return this.positions.keepSeparate(userId, params.id);
  }

  @Post("positions/preview")
  @HttpCode(200)
  @ApiOperation({
    summary: "Prévia do efeito de uma posição nova na carteira (não grava)",
    description: "Avisa quando a posição afasta alguma classe do alvo do perfil.",
  })
  @ZodResponse({ status: 200, type: PositionPreviewDto })
  preview(
    @CurrentUser() userId: string,
    @Body() body: CreatePositionDto,
  ): Promise<PositionPreviewResponse> {
    return this.investments.preview(userId, body);
  }

  @Post("positions")
  @ApiOperation({ summary: "Cadastra uma posição manual" })
  @ZodResponse({ status: 201, type: PositionDto })
  create(@CurrentUser() userId: string, @Body() body: CreatePositionDto): Promise<Position> {
    return this.positions.create(userId, body);
  }

  @Get("positions/:id")
  @ApiOperation({ summary: "Uma posição" })
  @ZodResponse({ type: PositionDto })
  get(@CurrentUser() userId: string, @Param() params: PositionIdParamDto): Promise<Position> {
    return this.investments.get(userId, params.id);
  }

  @Patch("positions/:id")
  @ApiOperation({
    summary: "Corrige a posição",
    description:
      "Correção não gera aporte nem resgate. Para movimentar, use `/movements`. Posição do Open " +
      "Finance só muda pela instituição (409).",
  })
  @ZodResponse({ type: PositionDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: PositionIdParamDto,
    @Body() body: UpdatePositionDto,
  ): Promise<Position> {
    return this.positions.update(userId, params.id, body);
  }

  @Delete("positions/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Remove a posição e as movimentações dela" })
  remove(@CurrentUser() userId: string, @Param() params: PositionIdParamDto): Promise<void> {
    return this.positions.remove(userId, params.id);
  }

  @Post("positions/:id/movements")
  @DailyUserLimit("movement", 300)
  @ApiOperation({
    summary: "Aporte ou resgate",
    description: "Atualiza quantidade e preço médio e grava o evento (base do aporte do ano).",
  })
  @ZodResponse({ status: 201, type: MovementResponseDto })
  addMovement(
    @CurrentUser() userId: string,
    @Param() params: PositionIdParamDto,
    @Body() body: CreateMovementDto,
  ): Promise<MovementResponse> {
    return this.movements.add(userId, params.id, body);
  }
}
