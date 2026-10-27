import { Body, Controller, Delete, HttpCode } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { WithoutPlan } from "@/common/plans";
import { deleteAccountRequestSchema } from "@/shared/schemas";
import { AccountDeletionService } from "./account-deletion.service";

class DeleteAccountDto extends createZodDto(deleteAccountRequestSchema) {}

@ApiTags("users")
@Controller("me")
@WithoutPlan()
export class AccountDeletionController {
  constructor(private readonly deletion: AccountDeletionService) {}

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    summary: "Exclui a conta e todos os dados (LGPD)",
    description:
      "Revoga as conexões de Open Finance, apaga os arquivos de relatório e o usuário (os dados somem em cascata). Pede `{ confirm: true }`. Se um serviço de fora falha, nada é apagado do usuário e a resposta é 503.",
  })
  remove(@CurrentUser() userId: string, @Body() _body: DeleteAccountDto): Promise<void> {
    return this.deletion.deleteAccount(userId);
  }
}
