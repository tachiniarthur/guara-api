import { Body, Controller, Get, Param, Patch, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type Transaction,
  type TransactionListResponse,
  type UpdateTransactionResponse,
  transactionIdParamSchema,
  transactionListQuerySchema,
  transactionListResponseSchema,
  transactionSchema,
  updateTransactionRequestSchema,
  updateTransactionResponseSchema,
} from "@/shared/schemas";
import { TransactionsReadService } from "./transactions-read.service";

class TransactionDto extends createZodDto(transactionSchema) {}
class TransactionListQueryDto extends createZodDto(transactionListQuerySchema) {}
class TransactionListDto extends createZodDto(transactionListResponseSchema) {}
class TransactionIdParamDto extends createZodDto(transactionIdParamSchema) {}
class UpdateTransactionDto extends createZodDto(updateTransactionRequestSchema) {}
class UpdateTransactionResponseDto extends createZodDto(updateTransactionResponseSchema) {}

@ApiTags("transactions")
@Controller("transactions")
export class TransactionsController {
  constructor(private readonly transactions: TransactionsReadService) {}

  @Get()
  @ApiOperation({
    summary: "Lançamentos com filtros e busca, do mais recente ao mais antigo (por cursor)",
  })
  @ZodResponse({ type: TransactionListDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: TransactionListQueryDto,
  ): Promise<TransactionListResponse> {
    return this.transactions.list(userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um lançamento" })
  @ZodResponse({ type: TransactionDto })
  get(@CurrentUser() userId: string, @Param() params: TransactionIdParamDto): Promise<Transaction> {
    return this.transactions.get(userId, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Corrige a categoria e/ou a nota",
    description:
      "Categoria escolhida aqui nunca é sobrescrita por regra ou pelo sync. `applyToFuture` cria a regra do estabelecimento; `applyToPast` também reaplica nos últimos 90 dias (num job).",
  })
  @ZodResponse({ type: UpdateTransactionResponseDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: TransactionIdParamDto,
    @Body() body: UpdateTransactionDto,
  ): Promise<UpdateTransactionResponse> {
    return this.transactions.update(userId, params.id, body);
  }
}
