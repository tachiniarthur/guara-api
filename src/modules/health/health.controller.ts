import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import { ApiOperation, ApiServiceUnavailableResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { Public } from "@/common/auth";
import { type HealthResponse, healthResponseSchema } from "@/shared/schemas";
import { HealthService } from "./health.service";

class HealthResponseDto extends createZodDto(healthResponseSchema) {}

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Saúde da API (banco e Redis)", security: [] })
  @ZodResponse({ status: HttpStatus.OK, type: HealthResponseDto })
  @ApiServiceUnavailableResponse({
    type: HealthResponseDto.Output,
    description: "Alguma dependência fora",
  })
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status !== "ok") res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
