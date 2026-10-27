import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import { type MeResponse, meResponseSchema, updateMeRequestSchema } from "@/shared/schemas";
import { UsersService } from "./users.service";

class MeResponseDto extends createZodDto(meResponseSchema) {}
class UpdateMeDto extends createZodDto(updateMeRequestSchema) {}

/** Só HTTP: o pipe global valida o DTO e o controller repassa ao service. */
@ApiTags("users")
@Controller("me")
@WithoutPlan()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: "Perfil do usuário logado (criado na primeira chamada)" })
  @ZodResponse({ type: MeResponseDto })
  getMe(@CurrentUser() userId: string): Promise<MeResponse> {
    return this.users.getMe(userId);
  }

  @Patch()
  @ApiOperation({ summary: "Atualiza o perfil do usuário logado" })
  @ZodResponse({ type: MeResponseDto })
  updateMe(@CurrentUser() userId: string, @Body() body: UpdateMeDto): Promise<MeResponse> {
    return this.users.updateMe(userId, body);
  }
}
