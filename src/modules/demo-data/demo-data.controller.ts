import { Controller, Delete, Get, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { type DemoDataStatus, demoDataStatusSchema } from "@/shared/schemas";
import { DemoDataService } from "./demo-data.service";

class DemoDataStatusDto extends createZodDto(demoDataStatusSchema) {}

const ONLY_TEST =
  "Só no ambiente de teste (`ALLOW_DEMO_DATA=true`); sem a variável, como em produção, 403 `FORBIDDEN`.";

@ApiTags("demo-data")
@Controller("me/demo-data")
export class DemoDataController {
  constructor(private readonly demoData: DemoDataService) {}

  @Get()
  @ApiOperation({ summary: "Se há dados de exemplo neste ambiente e se a conta está com eles" })
  @ZodResponse({ type: DemoDataStatusDto })
  status(@CurrentUser() userId: string): Promise<DemoDataStatus> {
    return this.demoData.status(userId);
  }

  @Post()
  @ApiOperation({
    summary: "Grava dados de exemplo na conta",
    description:
      "Banco com conta, poupança, cartão e 6 meses de lançamentos; carteira com histórico de um ano; " +
      "bens, metas, tetos, alertas e simulações. Troca o que a conta já tem nessas áreas (nada do " +
      `Open Finance). ${ONLY_TEST}`,
  })
  @ZodResponse({ status: 201, type: DemoDataStatusDto })
  seed(@CurrentUser() userId: string): Promise<DemoDataStatus> {
    return this.demoData.seed(userId);
  }

  @Delete()
  @ApiOperation({
    summary: "Apaga os dados de exemplo da conta",
    description: `Apaga o que o POST grava (e o que a conta tinha nessas áreas). ${ONLY_TEST}`,
  })
  @ZodResponse({ type: DemoDataStatusDto })
  clear(@CurrentUser() userId: string): Promise<DemoDataStatus> {
    return this.demoData.clear(userId);
  }
}
