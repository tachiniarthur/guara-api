import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type AllocationProfilesScreenResponse,
  type AllocationView,
  type DuplicatesScreenResponse,
  type InvestmentsScreenResponse,
  type PerformanceScreenResponse,
  type PositionsScreenResponse,
  allocationProfilesScreenResponseSchema,
  allocationViewSchema,
  duplicatesScreenResponseSchema,
  evolutionQuerySchema,
  investmentsScreenResponseSchema,
  performanceScreenResponseSchema,
  positionsScreenResponseSchema,
} from "@/shared/schemas";
import { InvestmentsScreenService } from "./investments-screen.service";

class InvestmentsScreenDto extends createZodDto(investmentsScreenResponseSchema) {}
class PerformanceQueryDto extends createZodDto(evolutionQuerySchema) {}
class PerformanceScreenDto extends createZodDto(performanceScreenResponseSchema) {}
class PositionsScreenDto extends createZodDto(positionsScreenResponseSchema) {}
class AllocationScreenDto extends createZodDto(allocationViewSchema) {}
class AllocationProfilesScreenDto extends createZodDto(allocationProfilesScreenResponseSchema) {}
class DuplicatesScreenDto extends createZodDto(duplicatesScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/investments")
export class InvestmentsScreenController {
  constructor(private readonly investmentsScreen: InvestmentsScreenService) {}

  @Get()
  @ApiOperation({
    summary: "Investimentos: patrimônio, maiores posições, países, bens, alertas e alocação",
  })
  @ZodResponse({ type: InvestmentsScreenDto })
  getOverview(@CurrentUser() userId: string): Promise<InvestmentsScreenResponse> {
    return this.investmentsScreen.getOverview(userId);
  }

  @Get("performance")
  @ApiOperation({ summary: "Rentabilidade da carteira e o CDI, mês a mês (6m, 12m ou tudo)" })
  @ZodResponse({ type: PerformanceScreenDto })
  getPerformance(
    @CurrentUser() userId: string,
    @Query() query: PerformanceQueryDto,
  ): Promise<PerformanceScreenResponse> {
    return this.investmentsScreen.getPerformance(userId, query);
  }

  @Get("positions")
  @ApiOperation({ summary: "Todas as posições, por classe, com os totais" })
  @ZodResponse({ type: PositionsScreenDto })
  listPositions(@CurrentUser() userId: string): Promise<PositionsScreenResponse> {
    return this.investmentsScreen.listPositions(userId);
  }

  @Get("allocation")
  @ApiOperation({ summary: "Alocação atual contra o alvo do perfil, por classe" })
  @ZodResponse({ type: AllocationScreenDto })
  getAllocation(@CurrentUser() userId: string): Promise<AllocationView> {
    return this.investmentsScreen.getAllocation(userId);
  }

  @Get("allocation/profiles")
  @ApiOperation({ summary: "A carteira de hoje contra o alvo de cada perfil" })
  @ZodResponse({ type: AllocationProfilesScreenDto })
  compareProfiles(@CurrentUser() userId: string): Promise<AllocationProfilesScreenResponse> {
    return this.investmentsScreen.compareProfiles(userId);
  }

  @Get("duplicates")
  @ApiOperation({ summary: "Cadastros manuais que repetem uma posição do Open Finance" })
  @ZodResponse({ type: DuplicatesScreenDto })
  listDuplicates(@CurrentUser() userId: string): Promise<DuplicatesScreenResponse> {
    return this.investmentsScreen.listDuplicates(userId);
  }
}
