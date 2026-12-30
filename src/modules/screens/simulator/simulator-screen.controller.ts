import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type GoalSimulatorResponse,
  type RetirementSimulatorResponse,
  type SavedSimulationsScreenResponse,
  type SpendingCutSimulatorResponse,
  goalSimulatorQuerySchema,
  goalSimulatorResponseSchema,
  retirementSimulatorQuerySchema,
  retirementSimulatorResponseSchema,
  savedSimulationsScreenResponseSchema,
  spendingCutSimulatorQuerySchema,
  spendingCutSimulatorResponseSchema,
} from "@/shared/schemas";
import { SimulatorScreenService } from "./simulator-screen.service";

class RetirementSimulatorQueryDto extends createZodDto(retirementSimulatorQuerySchema) {}
class RetirementSimulatorDto extends createZodDto(retirementSimulatorResponseSchema) {}
class GoalSimulatorQueryDto extends createZodDto(goalSimulatorQuerySchema) {}
class GoalSimulatorDto extends createZodDto(goalSimulatorResponseSchema) {}
class SpendingCutSimulatorQueryDto extends createZodDto(spendingCutSimulatorQuerySchema) {}
class SpendingCutSimulatorDto extends createZodDto(spendingCutSimulatorResponseSchema) {}
class SavedSimulationsScreenDto extends createZodDto(savedSimulationsScreenResponseSchema) {}

const PREMISES_NOTE =
  "Premissa que não vier usa o número da pessoa. É só leitura: não salva nem gasta a cota de " +
  "simulações do plano.";

@ApiTags("screens")
@Controller("screens/simulator")
export class SimulatorScreenController {
  constructor(private readonly simulatorScreen: SimulatorScreenService) {}

  @Get("retirement")
  @ApiOperation({ summary: "Simulador: aposentadoria", description: PREMISES_NOTE })
  @ZodResponse({ type: RetirementSimulatorDto })
  getRetirement(
    @CurrentUser() userId: string,
    @Query() query: RetirementSimulatorQueryDto,
  ): Promise<RetirementSimulatorResponse> {
    return this.simulatorScreen.getRetirement(userId, query);
  }

  @Get("goal")
  @ApiOperation({ summary: "Simulador: juntar para um objetivo", description: PREMISES_NOTE })
  @ZodResponse({ type: GoalSimulatorDto })
  getGoal(
    @CurrentUser() userId: string,
    @Query() query: GoalSimulatorQueryDto,
  ): Promise<GoalSimulatorResponse> {
    return this.simulatorScreen.getGoal(userId, query);
  }

  @Get("spending-cut")
  @ApiOperation({ summary: "Simulador: cortar um gasto", description: PREMISES_NOTE })
  @ZodResponse({ type: SpendingCutSimulatorDto })
  getSpendingCut(
    @CurrentUser() userId: string,
    @Query() query: SpendingCutSimulatorQueryDto,
  ): Promise<SpendingCutSimulatorResponse> {
    return this.simulatorScreen.getSpendingCut(userId, query);
  }

  @Get("saved")
  @RequiresFeature(PlanFeature.SAVED_SIMULATIONS)
  @ApiOperation({ summary: "Simulações salvas na conta" })
  @ZodResponse({ type: SavedSimulationsScreenDto })
  listSaved(@CurrentUser() userId: string): Promise<SavedSimulationsScreenResponse> {
    return this.simulatorScreen.listSaved(userId);
  }
}
