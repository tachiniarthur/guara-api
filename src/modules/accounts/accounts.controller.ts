import { Controller, Get, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type AccountDetailResponse,
  type AccountListResponse,
  accountDetailResponseSchema,
  accountIdParamSchema,
  accountListResponseSchema,
} from "@/shared/schemas";
import { AccountsReadService } from "./accounts-read.service";

class AccountListDto extends createZodDto(accountListResponseSchema) {}
class AccountDetailDto extends createZodDto(accountDetailResponseSchema) {}
class AccountIdParamDto extends createZodDto(accountIdParamSchema) {}

@ApiTags("accounts")
@Controller("accounts")
export class AccountsController {
  constructor(private readonly accounts: AccountsReadService) {}

  @Get()
  @ApiOperation({
    summary: "Contas e cartões conectados, com saldos, faturas abertas e limite disponível",
    description: "Sem banco conectado: `hasAccounts: false`, lista vazia e totais null.",
  })
  @ZodResponse({ type: AccountListDto })
  list(@CurrentUser() userId: string): Promise<AccountListResponse> {
    return this.accounts.list(userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Uma conta ou cartão: saldo, movimento do mês e últimos lançamentos" })
  @ZodResponse({ type: AccountDetailDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: AccountIdParamDto,
  ): Promise<AccountDetailResponse> {
    return this.accounts.get(userId, params.id);
  }
}
