import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type BelongingPreviewResponse,
  type BelongingScreenResponse,
  belongingIdParamSchema,
  belongingPreviewQuerySchema,
  belongingPreviewResponseSchema,
  belongingScreenResponseSchema,
} from "@/shared/schemas";
import { BelongingScreenService } from "./belonging-screen.service";

class BelongingPreviewQueryDto extends createZodDto(belongingPreviewQuerySchema) {}
class BelongingPreviewDto extends createZodDto(belongingPreviewResponseSchema) {}
class BelongingScreenIdDto extends createZodDto(belongingIdParamSchema) {}
class BelongingScreenDto extends createZodDto(belongingScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/investments/belongings")
export class BelongingScreenController {
  constructor(private readonly belongingScreen: BelongingScreenService) {}

  @Get("preview")
  @ApiOperation({ summary: "O patrimônio total com o bem que está sendo cadastrado (não grava)" })
  @ZodResponse({ type: BelongingPreviewDto })
  preview(
    @CurrentUser() userId: string,
    @Query() query: BelongingPreviewQueryDto,
  ): Promise<BelongingPreviewResponse> {
    return this.belongingScreen.preview(userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um imóvel ou veículo e quanto ele pesa no patrimônio" })
  @ZodResponse({ type: BelongingScreenDto })
  getBelonging(
    @CurrentUser() userId: string,
    @Param() params: BelongingScreenIdDto,
  ): Promise<BelongingScreenResponse> {
    return this.belongingScreen.getBelonging(userId, params.id);
  }
}
