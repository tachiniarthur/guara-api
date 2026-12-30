import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type TransactionDaysResponse,
  type TransactionDetailScreenResponse,
  type TransactionsScreenResponse,
  transactionDaysQuerySchema,
  transactionDaysResponseSchema,
  transactionDetailScreenResponseSchema,
  transactionIdParamSchema,
  transactionsScreenResponseSchema,
} from "@/shared/schemas";
import { TransactionsScreenService } from "./transactions-screen.service";

class TransactionsScreenDto extends createZodDto(transactionsScreenResponseSchema) {}
class TransactionDaysQueryDto extends createZodDto(transactionDaysQuerySchema) {}
class TransactionDaysDto extends createZodDto(transactionDaysResponseSchema) {}
class TransactionIdParamDto extends createZodDto(transactionIdParamSchema) {}
class TransactionDetailScreenDto extends createZodDto(transactionDetailScreenResponseSchema) {}

@ApiTags("screens")
@Controller("screens/transactions")
export class TransactionsScreenController {
  constructor(private readonly transactionsScreen: TransactionsScreenService) {}

  @Get()
  @ApiOperation({ summary: "Resumo do mês atual ao lado da lista de lançamentos" })
  @ZodResponse({ type: TransactionsScreenDto })
  getSummary(@CurrentUser() userId: string): Promise<TransactionsScreenResponse> {
    return this.transactionsScreen.getSummary(userId);
  }

  @Get("days")
  @ApiOperation({
    summary: "Lançamentos do mês atual por dia, com busca, banco e páginas",
    description: "Um dia pode continuar na página seguinte; o total dele é o do dia inteiro.",
  })
  @ZodResponse({ type: TransactionDaysDto })
  listDays(
    @CurrentUser() userId: string,
    @Query() query: TransactionDaysQueryDto,
  ): Promise<TransactionDaysResponse> {
    return this.transactionsScreen.listDays(userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um lançamento, com os detalhes do banco e a categoria" })
  @ZodResponse({ type: TransactionDetailScreenDto })
  getDetail(
    @CurrentUser() userId: string,
    @Param() params: TransactionIdParamDto,
  ): Promise<TransactionDetailScreenResponse> {
    return this.transactionsScreen.getDetail(userId, params.id);
  }
}
