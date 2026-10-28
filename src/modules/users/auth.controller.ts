import { Body, Controller, HttpCode, HttpStatus, Ip, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { Public } from "@/common/auth";
import {
  type EmailStatusResponse,
  emailStatusRequestSchema,
  emailStatusResponseSchema,
} from "@/shared/schemas";
import { EmailStatusService } from "./email-status.service";

class EmailStatusDto extends createZodDto(emailStatusRequestSchema) {}
class EmailStatusResponseDto extends createZodDto(emailStatusResponseSchema) {}

/** Rotas públicas de apoio ao login (o login em si é do Supabase Auth). */
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly emailStatus: EmailStatusService) {}

  @Public()
  @Post("email-status")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Se o e-mail já tem conta e por quais meios (Criar conta avisa em vez de mandar código)",
    security: [],
  })
  @ZodResponse({ status: HttpStatus.OK, type: EmailStatusResponseDto })
  check(@Body() body: EmailStatusDto, @Ip() ip: string): Promise<EmailStatusResponse> {
    return this.emailStatus.check(body.email, ip);
  }
}
