import { Body, Controller, Get, Patch, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type MeResponse,
  meResponseSchema,
  setCpfRequestSchema,
  updateMeRequestSchema,
} from "@/shared/schemas";
import { UsersService } from "./users.service";

class MeResponseDto extends createZodDto(meResponseSchema) {}
class UpdateMeDto extends createZodDto(updateMeRequestSchema) {}
class SetCpfDto extends createZodDto(setCpfRequestSchema) {}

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

  @Put("cpf")
  @ApiOperation({
    summary: "Informa o CPF da conta (cifrado; não muda depois). Outro CPF já usado: 409",
  })
  @ZodResponse({ type: MeResponseDto })
  setCpf(@CurrentUser() userId: string, @Body() body: SetCpfDto): Promise<MeResponse> {
    return this.users.setCpf(userId, body);
  }
}
