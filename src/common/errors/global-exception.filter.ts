import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { ZodValidationException } from "nestjs-zod";
import { ZodError } from "zod";
import { AppException, type ErrorBody } from "./app.exception";
import { DEFAULT_MESSAGES, ERROR_STATUS, ErrorCode } from "./error-code";

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

function toIssues(error: ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    code: issue.code,
    message: issue.message,
  }));
}

const STATUS_TO_CODE: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ErrorCode.VALIDATION_ERROR,
};

/** Converte qualquer exceção em `{ status, body }` no formato padrão da API. */
export function toErrorResponse(exception: unknown): { status: number; body: ErrorBody } {
  const build = (code: ErrorCode, message: string, details: unknown = null, status?: number) => ({
    status: status ?? ERROR_STATUS[code],
    body: { error: { code, message, details } },
  });

  if (exception instanceof AppException) {
    return build(exception.code, exception.message, exception.details, exception.getStatus());
  }

  const zodError =
    exception instanceof ZodValidationException
      ? exception.getZodError()
      : exception instanceof ZodError
        ? exception
        : null;
  if (zodError instanceof ZodError) {
    const code = ErrorCode.VALIDATION_ERROR;
    return build(code, DEFAULT_MESSAGES[code], { issues: toIssues(zodError) });
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status >= 500) {
      return build(
        ErrorCode.INTERNAL_ERROR,
        DEFAULT_MESSAGES[ErrorCode.INTERNAL_ERROR],
        null,
        status,
      );
    }
    const code = STATUS_TO_CODE[status] ?? ErrorCode.BAD_REQUEST;
    // Mensagens internas do Nest vêm em inglês; o usuário recebe a padrão em pt-BR.
    return build(code, DEFAULT_MESSAGES[code], null, status);
  }

  if (isClientHttpError(exception)) {
    return build(
      ErrorCode.BAD_REQUEST,
      DEFAULT_MESSAGES[ErrorCode.BAD_REQUEST],
      null,
      exception.status,
    );
  }

  return build(ErrorCode.INTERNAL_ERROR, DEFAULT_MESSAGES[ErrorCode.INTERNAL_ERROR]);
}

/** Recusa do leitor de corpo do Express: grande demais (413), formato não aceito (415), cortado. */
function isClientHttpError(exception: unknown): exception is Error & { status: number } {
  if (!(exception instanceof Error)) return false;
  const { status, expose } = exception as { status?: unknown; expose?: unknown };
  return expose === true && typeof status === "number" && status >= 400 && status < 500;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body } = toErrorResponse(exception);

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception : { exception }, "unhandled error");
    }

    if (host.getType() !== "http") {
      throw exception;
    }
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      // O erro veio no meio de uma resposta em streaming: não dá mais para trocar o status.
      response.end();
      return;
    }
    response.status(status).json(body);
  }
}
