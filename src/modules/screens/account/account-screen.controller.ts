import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import {
  type ProfileScreenResponse,
  type ShellResponse,
  profileScreenResponseSchema,
  shellResponseSchema,
} from "@/shared/schemas";
import { AccountScreenService } from "./account-screen.service";

class ShellDto extends createZodDto(shellResponseSchema) {}
class ProfileScreenDto extends createZodDto(profileScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens")
@WithoutPlan()
export class AccountScreenController {
  constructor(private readonly accountScreen: AccountScreenService) {}

  @Get("shell")
  @ApiOperation({ summary: "Quem está logado, no menu e nos cabeçalhos" })
  @ZodResponse({ type: ShellDto })
  getShell(@CurrentUser() userId: string): Promise<ShellResponse> {
    return this.accountScreen.getShell(userId);
  }

  @Get("profile")
  @ApiOperation({
    summary: "Meu perfil: dados da conta, perfil de investidor e bancos conectados",
    description: "Sem plano em vigor, vêm só os dados da conta.",
  })
  @ZodResponse({ type: ProfileScreenDto })
  getProfile(@CurrentUser() userId: string): Promise<ProfileScreenResponse> {
    return this.accountScreen.getProfile(userId);
  }
}
