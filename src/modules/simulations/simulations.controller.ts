import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, ZodValidationPipe, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { PlanFeature, RequiresFeature } from "@/common/plans";
import {
  type CreateSimulationRequest,
  type RunSimulationRequest,
  type SavedSimulation,
  type SimulationDefaultsResponse,
  type SimulationListResponse,
  type SimulationRun,
  type SpendingSuggestionsResponse,
  createSimulationRequestSchema,
  runSimulationRequestSchema,
  savedSimulationSchema,
  simulationDefaultsResponseSchema,
  simulationIdParamSchema,
  simulationListResponseSchema,
  simulationRunSchema,
  spendingSuggestionsResponseSchema,
  updateSimulationRequestSchema,
} from "@/shared/schemas";
import { SimulationInputsService } from "./simulation-inputs.service";
import { SimulationsService } from "./simulations.service";

class SimulationDefaultsDto extends createZodDto(simulationDefaultsResponseSchema) {}
class SpendingSuggestionsDto extends createZodDto(spendingSuggestionsResponseSchema) {}
class UpdateSimulationDto extends createZodDto(updateSimulationRequestSchema) {}
class SimulationListDto extends createZodDto(simulationListResponseSchema) {}
class SimulationIdParamDto extends createZodDto(simulationIdParamSchema) {}
// Uniões por `kind`: uma classe não pode estender um tipo união, então estes DTOs ficam como
// valor, com o nome dado à mão (é o nome do schema no OpenAPI; sem ele, todos viram
// `AugmentedZodDto`). O body é validado pelo pipe do próprio parâmetro (o global não vê o tipo).
const named = <T extends object>(name: string, dto: T): T =>
  Object.defineProperty(dto, "name", { value: name });
const RunSimulationDto = named("RunSimulationDto", createZodDto(runSimulationRequestSchema));
const CreateSimulationDto = named(
  "CreateSimulationDto",
  createZodDto(createSimulationRequestSchema),
);
const SimulationRunDto = named("SimulationRunDto", createZodDto(simulationRunSchema));
const SavedSimulationDto = named("SavedSimulationDto", createZodDto(savedSimulationSchema));

const ESTIMATE_NOTE =
  "Estimativa a partir das premissas (padrão: CDI ao ano e IPCA de 12 meses, as taxas de " +
  "referência salvas), com valores nominais e de hoje. Sem taxa salva e sem valor informado, 422.";

@ApiTags("simulations")
@Controller("simulations")
export class SimulationsController {
  constructor(
    private readonly simulations: SimulationsService,
    private readonly inputs: SimulationInputsService,
  ) {}

  @Get("defaults")
  @ApiOperation({
    summary: "Premissas padrão, taxas de referência e valor investido da carteira",
    description: "Taxa que nunca foi salva vem null; `stale` indica valor antigo.",
  })
  @ZodResponse({ type: SimulationDefaultsDto })
  defaults(@CurrentUser() userId: string): Promise<SimulationDefaultsResponse> {
    return this.simulations.defaults(userId);
  }

  @Get("spending-suggestions")
  @ApiOperation({
    summary: 'Gastos do usuário para o modo "cortar um gasto"',
    description:
      "As maiores categorias pela média dos 3 meses anteriores e as assinaturas ativas. No modo de corte, mande `source` em vez do valor para usar um deles.",
  })
  @ZodResponse({ type: SpendingSuggestionsDto })
  spendingSuggestions(@CurrentUser() userId: string): Promise<SpendingSuggestionsResponse> {
    return this.inputs.spendingSuggestions(userId);
  }

  @Post("run")
  @HttpCode(200)
  @ApiOperation({ summary: "Calcula uma simulação sem salvar", description: ESTIMATE_NOTE })
  @ApiBody({ type: RunSimulationDto })
  @ZodResponse({ status: 200, type: SimulationRunDto })
  run(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(RunSimulationDto)) body: RunSimulationRequest,
  ): Promise<SimulationRun> {
    return this.simulations.run(userId, body);
  }

  @Post()
  @RequiresFeature(PlanFeature.SAVED_SIMULATIONS)
  @ApiOperation({
    summary: "Calcula e salva uma simulação",
    description: `${ESTIMATE_NOTE} Guarda a entrada e as premissas; o resultado é refeito na leitura.`,
  })
  @ApiBody({ type: CreateSimulationDto })
  @ZodResponse({ status: 201, type: SavedSimulationDto })
  create(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(CreateSimulationDto)) body: CreateSimulationRequest,
  ): Promise<SavedSimulation> {
    return this.simulations.create(userId, body);
  }

  @Get()
  @RequiresFeature(PlanFeature.SAVED_SIMULATIONS)
  @ApiOperation({ summary: "Simulações salvas, da mais nova para a mais antiga" })
  @ZodResponse({ type: SimulationListDto })
  list(@CurrentUser() userId: string): Promise<SimulationListResponse> {
    return this.simulations.list(userId);
  }

  @Get(":id")
  @RequiresFeature(PlanFeature.SAVED_SIMULATIONS)
  @ApiOperation({ summary: "Uma simulação salva, com as premissas de quando foi salva" })
  @ZodResponse({ type: SavedSimulationDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: SimulationIdParamDto,
  ): Promise<SavedSimulation> {
    return this.simulations.get(userId, params.id);
  }

  @Patch(":id")
  @RequiresFeature(PlanFeature.SAVED_SIMULATIONS)
  @ApiOperation({ summary: "Renomeia a simulação" })
  @ZodResponse({ type: SavedSimulationDto })
  rename(
    @CurrentUser() userId: string,
    @Param() params: SimulationIdParamDto,
    @Body() body: UpdateSimulationDto,
  ): Promise<SavedSimulation> {
    return this.simulations.rename(userId, params.id, body.name);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary: "Apaga a simulação",
    description: "Metas criadas a partir dela continuam, sem o vínculo.",
  })
  remove(@CurrentUser() userId: string, @Param() params: SimulationIdParamDto): Promise<void> {
    return this.simulations.remove(userId, params.id);
  }
}
