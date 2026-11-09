import { Body, Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type LayoutResponse,
  layoutResponseSchema,
  layoutScreenParamSchema,
  saveLayoutRequestSchema,
} from "@/shared/schemas";
import { LayoutsService } from "./layouts.service";

class LayoutDto extends createZodDto(layoutResponseSchema) {}
class LayoutScreenParamDto extends createZodDto(layoutScreenParamSchema) {}
class SaveLayoutDto extends createZodDto(saveLayoutRequestSchema) {}

@ApiTags("layouts")
@Controller("me/layouts")
export class LayoutsController {
  constructor(private readonly layouts: LayoutsService) {}

  @Get(":screen")
  @ApiOperation({
    summary: "Layout personalizado da tela (home ou spending)",
    description: "Sem personalização, version e blocks vêm null: o app usa o layout padrão.",
  })
  @ZodResponse({ type: LayoutDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: LayoutScreenParamDto,
  ): Promise<LayoutResponse> {
    return this.layouts.get(userId, params.screen);
  }

  @Put(":screen")
  @ApiOperation({
    summary: "Salva o layout da tela: ordem, tamanho e blocos ocultos",
    description: "Só a disposição dos blocos que já existem; esconder não apaga dado nenhum.",
  })
  @ZodResponse({ type: LayoutDto })
  save(
    @CurrentUser() userId: string,
    @Param() params: LayoutScreenParamDto,
    @Body() body: SaveLayoutDto,
  ): Promise<LayoutResponse> {
    return this.layouts.save(userId, params.screen, body);
  }

  @Delete(":screen")
  @HttpCode(204)
  @ApiOperation({ summary: "Volta a tela ao layout padrão" })
  reset(@CurrentUser() userId: string, @Param() params: LayoutScreenParamDto): Promise<void> {
    return this.layouts.reset(userId, params.screen);
  }
}
