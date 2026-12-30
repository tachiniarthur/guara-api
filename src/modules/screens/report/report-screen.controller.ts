import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { CurrentUser } from "@/common/auth";
import {
  type ReportScreenResponse,
  type ReportTimelineDaysResponse,
  type ReportTimelineResponse,
  reportScreenQuerySchema,
  reportScreenResponseSchema,
  reportTimelineDaysQuerySchema,
  reportTimelineDaysResponseSchema,
  reportTimelineResponseSchema,
} from "@/shared/schemas";
import { ReportScreenService } from "./report-screen.service";

class ReportScreenQueryDto extends createZodDto(reportScreenQuerySchema) {}
class ReportScreenDto extends createZodDto(reportScreenResponseSchema) {}
class ReportTimelineDto extends createZodDto(reportTimelineResponseSchema) {}
class ReportTimelineDaysQueryDto extends createZodDto(reportTimelineDaysQuerySchema) {}
class ReportTimelineDaysDto extends createZodDto(reportTimelineDaysResponseSchema) {}

@ApiTags("screens")
@Controller("screens/report")
export class ReportScreenController {
  constructor(private readonly reportScreen: ReportScreenService) {}

  @Get()
  @ApiOperation({
    summary: "O relatório de um período",
    description: "403 (`PLAN_LIMIT_REACHED`) quando o plano não mostra todos os meses do período.",
  })
  @ZodResponse({ type: ReportScreenDto })
  get(
    @CurrentUser() userId: string,
    @Query() { period }: ReportScreenQueryDto,
  ): Promise<ReportScreenResponse> {
    return this.reportScreen.get(userId, period);
  }

  @Get("timeline")
  @ApiOperation({ summary: "O resumo acima da linha do tempo do período" })
  @ZodResponse({ type: ReportTimelineDto })
  getTimeline(
    @CurrentUser() userId: string,
    @Query() { period }: ReportScreenQueryDto,
  ): Promise<ReportTimelineResponse> {
    return this.reportScreen.getTimeline(userId, period);
  }

  @Get("timeline/days")
  @ApiOperation({
    summary: "Os lançamentos do período por dia, em páginas",
    description: "Um dia pode continuar na página seguinte.",
  })
  @ZodResponse({ type: ReportTimelineDaysDto })
  listTimelineDays(
    @CurrentUser() userId: string,
    @Query() query: ReportTimelineDaysQueryDto,
  ): Promise<ReportTimelineDaysResponse> {
    return this.reportScreen.listTimelineDays(userId, query);
  }
}
