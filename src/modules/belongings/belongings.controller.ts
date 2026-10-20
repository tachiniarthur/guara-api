import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type Belonging,
  type BelongingListResponse,
  belongingIdParamSchema,
  belongingListResponseSchema,
  belongingSchema,
  createBelongingRequestSchema,
  updateBelongingRequestSchema,
} from "@/shared/schemas";
import { BelongingsService } from "./belongings.service";

class BelongingDto extends createZodDto(belongingSchema) {}
class BelongingListDto extends createZodDto(belongingListResponseSchema) {}
class BelongingIdParamDto extends createZodDto(belongingIdParamSchema) {}
class CreateBelongingDto extends createZodDto(createBelongingRequestSchema) {}
class UpdateBelongingDto extends createZodDto(updateBelongingRequestSchema) {}

@ApiTags("belongings")
@Controller("belongings")
export class BelongingsController {
  constructor(private readonly belongings: BelongingsService) {}

  @Get()
  @ApiOperation({ summary: "Bens (imóveis e veículos) com os totais" })
  @ZodResponse({ type: BelongingListDto })
  list(@CurrentUser() userId: string): Promise<BelongingListResponse> {
    return this.belongings.list(userId);
  }

  @Post()
  @ApiOperation({
    summary: "Cadastra um bem",
    description: "Valor e saldo devedor informados. Entra no patrimônio total, não na alocação.",
  })
  @ZodResponse({ status: 201, type: BelongingDto })
  create(@CurrentUser() userId: string, @Body() body: CreateBelongingDto): Promise<Belonging> {
    return this.belongings.create(userId, body);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um bem" })
  @ZodResponse({ type: BelongingDto })
  get(@CurrentUser() userId: string, @Param() params: BelongingIdParamDto): Promise<Belonging> {
    return this.belongings.get(userId, params.id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Atualiza nome, valor ou saldo devedor" })
  @ZodResponse({ type: BelongingDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: BelongingIdParamDto,
    @Body() body: UpdateBelongingDto,
  ): Promise<Belonging> {
    return this.belongings.update(userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Remove o bem" })
  remove(@CurrentUser() userId: string, @Param() params: BelongingIdParamDto): Promise<void> {
    return this.belongings.remove(userId, params.id);
  }
}
