import { Body, Controller, HttpCode, HttpStatus, Ip, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse, createZodDto } from "nestjs-zod";
import { Public } from "@/common/auth";
import {
  type EmailStatusResponse,
  type LoginResponse,
  emailStatusRequestSchema,
  emailStatusResponseSchema,
  loginRequestSchema,
  loginResponseSchema,
} from "@/shared/schemas";
import { EmailStatusService } from "./email-status.service";
import { LoginService } from "./login.service";

class EmailStatusDto extends createZodDto(emailStatusRequestSchema) {}
class EmailStatusResponseDto extends createZodDto(emailStatusResponseSchema) {}
class LoginDto extends createZodDto(loginRequestSchema) {}
class LoginResponseDto extends createZodDto(loginResponseSchema) {}

/** Rotas públicas de apoio ao login (o login em si é do Supabase Auth). */
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly emailStatus: EmailStatusService,
    private readonly loginService: LoginService,
  ) {}

  @Public()
  @Post("email-status")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Se o e-mail (e o CPF, se vier) já tem conta e por quais meios (Criar conta avisa antes do código)",
    security: [],
  })
  @ZodResponse({ status: HttpStatus.OK, type: EmailStatusResponseDto })
  check(@Body() body: EmailStatusDto, @Ip() ip: string): Promise<EmailStatusResponse> {
    return this.emailStatus.check(body, ip);
  }

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Entra com e-mail ou CPF e senha e devolve a sessão (401 INVALID_CREDENTIALS se errar)",
    security: [],
  })
  @ZodResponse({ status: HttpStatus.OK, type: LoginResponseDto })
  login(@Body() body: LoginDto, @Ip() ip: string): Promise<LoginResponse> {
    return this.loginService.login(body, ip);
  }
}
