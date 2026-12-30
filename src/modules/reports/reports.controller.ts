import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import { DailyUserLimit } from "@/common/http";
import {
  type ReportExport,
  type ReportExportListResponse,
  createReportExportRequestSchema,
  reportExportIdParamSchema,
  reportExportListResponseSchema,
  reportExportSchema,
} from "@/shared/schemas";
import { ReportsService } from "./reports.service";

class ReportExportDto extends createZodDto(reportExportSchema) {}
class ReportExportListDto extends createZodDto(reportExportListResponseSchema) {}
class ReportExportIdParamDto extends createZodDto(reportExportIdParamSchema) {}
class CreateReportExportDto extends createZodDto(createReportExportRequestSchema) {}

@ApiTags("reports")
@Controller("reports/exports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @DailyUserLimit("report-export", 20)
  @HttpCode(202)
  @ApiOperation({
    summary: "Pede um relatório ou a cópia dos dados",
    description:
      "Gera em segundo plano e avisa quando fica pronto (notificação `report_ready`). No máximo 2 pedidos em andamento por usuário (409). O arquivo fica disponível por 7 dias.",
  })
  @ZodResponse({ status: 202, type: ReportExportDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreateReportExportDto,
  ): Promise<ReportExport> {
    return this.reports.create(userId, body);
  }

  @Get()
  @ApiOperation({ summary: "Pedidos de relatório do usuário, do mais novo ao mais antigo" })
  @ZodResponse({ type: ReportExportListDto })
  list(@CurrentUser() userId: string): Promise<ReportExportListResponse> {
    return this.reports.list(userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Um pedido de relatório e o status dele" })
  @ZodResponse({ type: ReportExportDto })
  get(
    @CurrentUser() userId: string,
    @Param() params: ReportExportIdParamDto,
  ): Promise<ReportExport> {
    return this.reports.get(userId, params.id);
  }

  @Get(":id/download")
  @ApiOperation({
    summary: "Baixa o arquivo pronto",
    description: "Só o dono baixa. Ainda gerando ou vencido: 409.",
  })
  @ApiProduces("text/csv", "application/pdf", "application/json")
  @ApiOkResponse({ description: "O arquivo", schema: { type: "string", format: "binary" } })
  async download(
    @CurrentUser() userId: string,
    @Param() params: ReportExportIdParamDto,
  ): Promise<StreamableFile> {
    const file = await this.reports.download(userId, params.id);
    return new StreamableFile(file.body, {
      type: file.contentType,
      length: file.body.length,
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Apaga o pedido e o arquivo" })
  remove(@CurrentUser() userId: string, @Param() params: ReportExportIdParamDto): Promise<void> {
    return this.reports.remove(userId, params.id);
  }
}
